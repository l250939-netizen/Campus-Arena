const mongoose = require("mongoose");
const { createHash } = require("node:crypto");
const schema = new mongoose.Schema({
  _id: String,
  count: Number,
  expires: { type: Date, expires: 0 },
});
const Bucket = mongoose.model("Quota", schema);

// Atomic fixed windows shared by all API replicas. Keys never contain raw emails or IPs.
async function allowed(key, limit, minutes = 1) {
  const width = minutes * 60000;
  const window = Math.floor(Date.now() / width);
  const id = createHash("sha256")
    .update(key + "|" + window)
    .digest("hex");
  const bucket = await Bucket.findByIdAndUpdate(
    id,
    {
      $inc: { count: 1 },
      $setOnInsert: { expires: new Date((window + 1) * width) },
    },
    { upsert: true, returnDocument: "after" },
  );
  return bucket.count <= limit;
}

module.exports = async function quota(req, res, next) {
  const reject = () =>
    res
      .set("Retry-After", "60")
      .status(429)
      .json({ message: "Too many requests. Please try again later." });
  if (!(await allowed("ip:" + req.ip, 600))) return reject();
  if (
    req.method === "DELETE" &&
    /^\/account\/?$/i.test(req.path) &&
    !(await allowed("delete:" + req.ip, 10, 10))
  )
    return reject();
  if (req.method !== "POST") return next();
  const action = req.path.toLowerCase().replace(/\/+$/, "");
  if (
    action === "/safety/report" &&
    !(await allowed("report:" + req.ip, 20, 10))
  )
    return reject();
  if (
    action === "/account/feedback" &&
    !(await allowed("feedback:" + req.ip, 20, 10))
  )
    return reject();
  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  if (action.startsWith("/auth/") || action.startsWith("/support/")) {
    if (!(await allowed("post:" + req.ip, 60))) return reject();
    if (email && !(await allowed(action + ":" + email, 10, 10)))
      return reject();
    if (
      [
        "/auth/register",
        "/auth/resend-verification",
        "/auth/forgot-password",
        "/support/bug-report",
      ].includes(action)
    ) {
      if (
        !(await allowed("mail:" + req.ip, 25, 10)) ||
        !(await allowed("mail:all", 300, 10))
      )
        return reject();
    }
  }
  next();
};
