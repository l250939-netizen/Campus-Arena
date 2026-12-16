const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getServerConfig } = require("../config");
const { isSmtpConfigured, sendEmail } = require("../utils/smtpService");

const router = express.Router();

const emailPattern =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const serverConfig = getServerConfig();
const verificationTokenLifetimeMs = 24 * 60 * 60 * 1000;
const configuredResendCooldownMs = Number(
  process.env.VERIFICATION_RESEND_COOLDOWN_MS || 60000,
);
const resendCooldownMs =
  Number.isFinite(configuredResendCooldownMs) && configuredResendCooldownMs >= 0
    ? configuredResendCooldownMs
    : 60000;

function publicUser(user) {
  return {
    id: user._id,
    fullName: user.fullName,
    email: user.email,
    university: user.university,
    gender: user.gender,
    emailVerified: user.emailVerified,
    // Rewards are paused on main; restore this field with the rewards feature.
    // meritPoints: user.meritPoints,
  };
}

function createToken(user) {
  return jwt.sign(
    { userId: user._id.toString(), version: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function generateVerificationToken() {
  return crypto.randomBytes(32).toString("hex");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll(String.fromCharCode(34), "&quot;")
    .replaceAll("'", "&#39;");
}

async function sendVerificationEmail(user, token) {
  if (!isSmtpConfigured()) {
    return { sent: false, notConfigured: true };
  }

  try {
    const verificationUrl = new URL("/verify-email", serverConfig.appUrl);

    if (serverConfig.isProduction && verificationUrl.protocol !== "https:") {
      console.error(
        "Verification email not sent: APP_URL must use HTTPS in production.",
      );
      return { sent: false };
    }

    verificationUrl.hash = "token=" + token;

    const safeName = escapeHtml(user.fullName);
    const safeEmail = escapeHtml(user.email);
    const safeUrl = escapeHtml(verificationUrl.toString());

    await sendEmail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: user.email,
      subject: "Verify your CampusArena account",
      text: [
        `Welcome to CampusArena, ${user.fullName}.`,
        `Registration email: ${user.email}`,
        "Verify your email using this link:",
        verificationUrl.toString(),
        "This link expires in 24 hours. If it expires, return to CampusArena and request another verification email.",
      ].join("\n\n"),
      html: `
        <!doctype html>
        <html lang="en">
          <body style="margin:0;padding:24px;background:#f4f6ef;font-family:Arial,sans-serif;color:#1c2920;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e7da;border-radius:12px;">
              <tr><td style="padding:28px 32px 12px;">
                <p style="margin:0;color:#52670a;font-size:13px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;">CampusArena</p>
                <h1 style="margin:18px 0 12px;font-size:24px;line-height:1.25;">Welcome to the arena, ${safeName}.</h1>
                <p style="margin:0 0 12px;line-height:1.6;">Confirm your email address to activate your CampusArena account.</p>
                <p style="margin:0 0 24px;color:#526052;font-size:14px;">Registration email: <strong>${safeEmail}</strong></p>
                <p style="margin:0 0 24px;"><a href="${safeUrl}" style="display:inline-block;padding:13px 22px;border-radius:8px;background:#d8ff3e;color:#1c2920;font-weight:bold;text-decoration:none;">Verify Email</a></p>
                <p style="margin:0 0 12px;color:#526052;font-size:14px;line-height:1.6;">This link expires in 24 hours. If it expires, return to CampusArena and request another verification email.</p>
                <p style="margin:0 0 8px;color:#526052;font-size:13px;">If the button does not work, open this link:</p>
                <p style="margin:0 0 28px;overflow-wrap:anywhere;font-size:13px;"><a href="${safeUrl}" style="color:#52670a;">${safeUrl}</a></p>
              </td></tr>
            </table>
          </body>
        </html>
      `,
    });

    return { sent: true };
  } catch {
    console.error("Verification email could not be prepared or sent.");
    return { sent: false };
  }
}

async function createVerificationRecord(user) {
  const token = generateVerificationToken();
  const tokenHash = hashToken(token);

  user.verificationTokenHash = tokenHash;
  user.verificationTokenExpiresAt = new Date(
    Date.now() + verificationTokenLifetimeMs,
  );
  await user.save();

  return token;
}

function localVerificationFallback(emailResult, token) {
  if (!emailResult.notConfigured || process.env.NODE_ENV !== "test") {
    return {};
  }

  return {
    verificationToken: token,
    verificationInstructions:
      "SMTP is not configured. This development-only token can be used to verify the account locally.",
  };
}

function resendResponse(emailResult, token) {
  return {
    message:
      "If an account exists and is eligible, a verification email will be sent shortly.",
    ...localVerificationFallback(emailResult, token),
  };
}

const auth = require("../middleware/authMiddleware");
router.get("/me", auth, (req, res) => res.json({ user: publicUser(req.user) }));

function validPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    Buffer.byteLength(password) <= 72
  );
}

router.post("/register", async (req, res) => {
  try {
    const { fullName, email, password, confirmPassword, university, gender } =
      req.body;

    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof confirmPassword !== "string" ||
      university !== "FAST Islamabad"
    ) {
      return res.status(400).json({
        message: "Please provide valid registration details.",
      });
    }

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2 || cleanName.length > 100) {
      return res.status(400).json({
        message: "Name must be between 2 and 100 characters.",
      });
    }

    if (cleanEmail.length > 254 || !emailPattern.test(cleanEmail)) {
      return res.status(400).json({
        message: "Please provide a valid email address.",
      });
    }

    if (!validPassword(password)) {
      return res.status(400).json({
        message: "Use at least 8 characters and at most 72 UTF-8 bytes.",
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        message: "Passwords do not match.",
      });
    }

    const existingUser = await User.findOne({ email: cleanEmail });

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    const permittedGenders = ["Female", "Male", "Prefer not to say"];
    const normalizedGender = permittedGenders.includes(gender)
      ? gender
      : "Prefer not to say";

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      fullName: cleanName,
      email: cleanEmail,
      passwordHash,
      university,
      gender: normalizedGender,
      emailVerified: false,
    });

    const verificationToken = await createVerificationRecord(user);
    const emailResult = await sendVerificationEmail(user, verificationToken);
    const fallback = localVerificationFallback(emailResult, verificationToken);

    return res.status(201).json({
      message: emailResult.sent
        ? "Account created. Please verify your email to activate your account."
        : fallback.verificationToken
          ? "Account created. SMTP is not configured; use the development verification token below."
          : "Account created, but the verification email could not be sent. Please request another email later.",
      user: publicUser(user),
      verificationEmailSent: emailResult.sent,
      ...fallback,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    console.error("Registration error:", error.name, res.get("X-Request-Id"));

    return res.status(500).json({
      message: "Registration failed.",
    });
  }
});

async function verifyEmailToken(token) {
  if (
    typeof token !== "string" ||
    !token.trim() ||
    !/^[a-f0-9]{64}$/i.test(token.trim())
  ) {
    return {
      status: 400,
      body: { message: "Verification token is invalid or expired." },
    };
  }

  const matchingUser = await User.findOneAndUpdate(
    {
      emailVerified: false,
      verificationTokenHash: hashToken(token.trim()),
      verificationTokenExpiresAt: { $gt: new Date() },
    },
    {
      $set: {
        emailVerified: true,
        verificationTokenHash: null,
        verificationTokenExpiresAt: null,
      },
    },
    { returnDocument: "after" },
  );

  if (!matchingUser) {
    return {
      status: 400,
      body: { message: "Verification token is invalid or expired." },
    };
  }

  return {
    status: 200,
    body: {
      message: "Email verified successfully.",
      user: publicUser(matchingUser),
    },
  };
}

router.post("/verify-email", async (req, res) => {
  try {
    const result = await verifyEmailToken(req.body?.token);
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error(
      "Email verification error:",
      error.name,
      res.get("X-Request-Id"),
    );
    return res.status(500).json({
      message: "Email verification failed.",
    });
  }
});

// Legacy links only navigate. Explicit confirmation is required to consume the token.
router.get("/verify-email", (req, res) => {
  const target = new URL("/verify-email", serverConfig.appUrl);
  target.hash = new URLSearchParams({
    token: String(req.query.token || ""),
  }).toString();
  res.redirect(target.toString());
});

router.post("/resend-verification", async (req, res) => {
  try {
    const { email } = req.body;

    if (typeof email !== "string" || !emailPattern.test(email.trim())) {
      return res
        .status(400)
        .json({ message: "Please provide a valid email address." });
    }

    const now = Date.now();
    const user = await User.findOneAndUpdate(
      {
        email: email.trim().toLowerCase(),
        emailVerified: false,
        $and: [
          {
            $or: [
              { resendLock: null },
              { resendLock: { $lte: new Date(now) } },
            ],
          },
          {
            $or: [
              { verificationTokenExpiresAt: null },
              {
                verificationTokenExpiresAt: {
                  $lte: new Date(
                    now + verificationTokenLifetimeMs - resendCooldownMs,
                  ),
                },
              },
            ],
          },
        ],
      },
      {
        $set: { resendLock: new Date(now + Math.max(60000, resendCooldownMs)) },
      },
      { returnDocument: "after" },
    ).select("+resendLock");
    if (!user) return res.status(202).json(resendResponse({}, undefined));
    const verificationToken = generateVerificationToken();
    const emailResult = await sendVerificationEmail(user, verificationToken);
    if (
      emailResult.sent ||
      (emailResult.notConfigured && process.env.NODE_ENV === "test")
    ) {
      await User.updateOne(
        { _id: user._id, emailVerified: false, resendLock: user.resendLock },
        {
          $set: {
            verificationTokenHash: hashToken(verificationToken),
            verificationTokenExpiresAt: new Date(
              Date.now() + verificationTokenLifetimeMs,
            ),
          },
        },
      );
    }
    return res.status(202).json(resendResponse(emailResult, verificationToken));
  } catch (error) {
    console.error(
      "Resend verification error:",
      error.name,
      res.get("X-Request-Id"),
    );
    return res.status(202).json(resendResponse({}, undefined));
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+passwordHash");

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const passwordMatches =
      validPassword(password) &&
      (await bcrypt.compare(password, user.passwordHash));

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    if (!user.emailVerified) {
      return res.status(403).json({
        message: "Please verify your email before logging in.",
        requiresEmailVerification: true,
        email: user.email,
      });
    }

    const token = createToken(user);

    res.json({
      message: "Login successful.",
      token,
      user: publicUser(user),
      requiresEmailVerification: !user.emailVerified,
    });
  } catch (error) {
    console.error("Login error:", error.name, res.get("X-Request-Id"));

    return res.status(500).json({
      message: "Login failed.",
    });
  }
});

router.post("/logout", auth, async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  res.json({ message: "Signed out on all devices." });
});

router.post("/forgot-password", async (req, res) => {
  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  res
    .status(202)
    .json({
      message: "If the address is verified, check your email for a reset link.",
    });
  if (!emailPattern.test(email)) return;
  try {
    const user = await User.findOneAndUpdate(
      {
        email,
        emailVerified: true,
        $or: [{ resendLock: null }, { resendLock: { $lte: new Date() } }],
      },
      { $set: { resendLock: new Date(Date.now() + 60000) } },
      { returnDocument: "after" },
    );
    if (!user) return;
    const token = generateVerificationToken();
    const link = new URL("/reset-password", serverConfig.appUrl);
    link.hash = "token=" + token;
    await sendEmail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: "Reset your CampusArena password",
      text: "Reset within 30 minutes: " + link.href,
    });
    await User.updateOne(
      { _id: user._id, tokenVersion: user.tokenVersion },
      {
        $set: {
          resetHash: hashToken(token),
          resetUntil: new Date(Date.now() + 1800000),
        },
      },
    );
  } catch {
    console.error("Password recovery delivery failed");
  }
});

router.post("/reset-password", async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== "string" || !validPassword(password))
    return res
      .status(400)
      .json({
        message: "Use at least 8 characters and at most 72 UTF-8 bytes.",
      });
  const resetHash = hashToken(token);
  const match = { resetHash, resetUntil: { $gt: new Date() } };
  if (!(await User.exists(match)))
    return res.status(400).json({ message: "Invalid or expired link." });
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await User.updateOne(
    { resetHash, resetUntil: { $gt: new Date() } },
    {
      $set: { passwordHash },
      $unset: { resetHash: 1, resetUntil: 1 },
      $inc: { tokenVersion: 1 },
    },
  );
  if (!result.modifiedCount)
    return res.status(400).json({ message: "Invalid or expired link." });
  res.json({ message: "Password changed. Log in again." });
});

module.exports = router;
