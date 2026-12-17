const access = require("../services/access");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { registrationCampuses } = require("../campuses");
const {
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
} = require("../services/auth");

exports.me = (req, res) => {
  return res.json({ user: publicUser(req.user) });
};

exports.register = async (req, res) => {
  try {
    const { fullName, email, password, confirmPassword, university, gender } =
      req.body;

    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof confirmPassword !== "string" ||
      !registrationCampuses.includes(university)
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

    if (!access.allowed(cleanEmail))
      return res
        .status(403)
        .json({
          message:
            "This private beta requires an invitation. Use your invited email address.",
        });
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

    throw error;
  }
};

exports.verify = async (req, res) => {
  const result = await verifyEmailToken(req.body?.token);
  return res.status(result.status).json(result.body);
};

exports.redirect = (req, res) => {
  const target = new URL("/verify-email", serverConfig.appUrl);
  target.hash = new URLSearchParams({
    token: String(req.query.token || ""),
  }).toString();
  res.redirect(target.toString());
};

exports.resend = async (req, res) => {
  try {
    const { email } = req.body;

    if (typeof email !== "string" || !emailPattern.test(email.trim())) {
      return res
        .status(400)
        .json({ message: "Please provide a valid email address." });
    }

    if (!access.allowed(email))
      return res.status(202).json(resendResponse({}, undefined));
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
};

exports.login = async (req, res) => {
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

  if (
    !access.allowed(user.email) ||
    user.suspended ||
    user.deletionUntil > Date.now() ||
    !passwordMatches
  ) {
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
  const cookies = require("../services/remember");
  if (req.body.remember === true) cookies.remember(res, user);
  else cookies.clear(res);

  res.json({
    message: "Login successful.",
    token,
    user: publicUser(user),
    requiresEmailVerification: !user.emailVerified,
  });
};

exports.logout = async (req, res) => {
  require("../services/remember").clear(res);
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  res.json({ message: "Signed out on all devices." });
};

exports.forgot = async (req, res) => {
  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const { enqueue, deliver } = require("../services/recovery");
  const job =
    emailPattern.test(email) && access.allowed(email)
      ? await enqueue(email)
      : null;
  res.status(202).json({
    message: "If the address is verified, check your email for a reset link.",
  });
  // The intent is durable before replying. No provider round-trip in the public response.
  if (job)
    deliver(job._id).catch(() => console.error("Password recovery pending"));
};

exports.reset = async (req, res) => {
  const { token, password } = req.body;
  if (typeof token !== "string" || !validPassword(password))
    return res.status(400).json({
      message: "Use at least 8 characters and at most 72 UTF-8 bytes.",
    });
  const resetHash = hashToken(token);
  const match = {
    ...access.filter(),
    resetHash,
    resetUntil: { $gt: new Date() },
  };
  if (!(await User.exists(match)))
    return res.status(400).json({ message: "Invalid or expired link." });
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await User.updateOne(
    { ...access.filter(), resetHash, resetUntil: { $gt: new Date() } },
    {
      $set: { passwordHash },
      $unset: {
        resetHash: 1,
        resetUntil: 1,
        recoveryQueued: 1,
        recoveryDue: 1,
      },
      $inc: { tokenVersion: 1 },
    },
  );
  if (!result.modifiedCount)
    return res.status(400).json({ message: "Invalid or expired link." });
  res.json({ message: "Password changed. Log in again." });
};
