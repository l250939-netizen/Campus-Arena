const User = require("../models/User");
const { sendEmail } = require("./email");
const {
  generateVerificationToken,
  hashToken,
  serverConfig,
} = require("./auth");
const cutoff = () => new Date(Date.now() - 15 * 60000);
exports.enqueue = async (email) => {
  const now = new Date();
  return User.findOneAndUpdate(
    {
      email,
      emailVerified: true,
      suspended: { $ne: true },
      $or: [{ resendLock: null }, { resendLock: { $lte: now } }],
    },
    {
      $set: {
        resendLock: new Date(Date.now() + 60000),
        recoveryQueued: now,
        recoveryDue: now,
      },
    },
    { returnDocument: "after" },
  )
    .select("_id")
    .lean();
};
async function deliver(id, send = sendEmail) {
  const user = await User.findOneAndUpdate(
    {
      ...require("./access").filter(),
      _id: id,
      emailVerified: true,
      suspended: { $ne: true },
      recoveryDue: { $lte: new Date() },
      recoveryQueued: { $gt: cutoff() },
    },
    { $set: { recoveryDue: new Date(Date.now() + 120000) } },
    { returnDocument: "after" },
  ).select("email tokenVersion +recoveryQueued");
  if (!user) return;
  const token = generateVerificationToken();
  const link = new URL("/reset-password", serverConfig.appUrl);
  link.hash = "token=" + token;
  await send({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: user.email,
    subject: "Reset your CampusArena password",
    text: "Reset within 30 minutes: " + link.href,
  });
  await User.updateOne(
    {
      _id: user._id,
      tokenVersion: user.tokenVersion,
      recoveryQueued: user.recoveryQueued,
    },
    {
      $set: {
        resetHash: hashToken(token),
        resetUntil: new Date(Date.now() + 1800000),
      },
      $unset: { recoveryQueued: 1, recoveryDue: 1 },
    },
  );
}
exports.deliver = deliver;
exports.retry = async () => {
  await User.updateMany(
    { recoveryDue: { $lte: new Date() }, recoveryQueued: { $lte: cutoff() } },
    { $unset: { recoveryQueued: 1, recoveryDue: 1 } },
  );
  const pending = await User.find({
    ...require("./access").filter(),
    recoveryDue: { $lte: new Date() },
    suspended: { $ne: true },
  })
    .sort({ recoveryDue: 1 })
    .select("_id")
    .limit(10)
    .lean();
  for (const item of pending)
    await deliver(item._id).catch(() =>
      console.error("Password recovery pending"),
    );
};
