const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getServerConfig } = require("../config");
const { isEmailConfigured, sendEmail } = require("./email");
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
    bio: user.bio,
    admin: require("./admin").isAdmin(user),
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
  if (!isEmailConfigured()) {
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

function validPassword(password) {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    Buffer.byteLength(password) <= 72
  );
}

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
      ...require("./access").filter(),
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

module.exports = {
  emailPattern,
  serverConfig,
  verificationTokenLifetimeMs,
  resendCooldownMs,
  publicUser,
  createToken,
  hashToken,
  generateVerificationToken,
  sendVerificationEmail,
  createVerificationRecord,
  localVerificationFallback,
  resendResponse,
  validPassword,
  verifyEmailToken,
  sendEmail,
};
