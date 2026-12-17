const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { createToken, publicUser } = require("./auth");
const name = "arenaRemember";
const options = {
  path: "/api/auth",
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
};
function clear(res) {
  res.clearCookie(name, options);
}
function remember(res, user) {
  const token = jwt.sign(
    { sub: String(user._id), version: user.tokenVersion },
    process.env.JWT_SECRET,
    { audience: "restore", expiresIn: "7d" },
  );
  res.cookie(name, token, { ...options, maxAge: 7 * 86400000 });
}
async function restore(req, res) {
  if (!req.is("application/json")) return res.sendStatus(415);
  const cookie = req.headers.cookie
    ?.split(/;\s*/)
    .find((pair) => pair.startsWith(name + "="));
  let claims;
  try {
    claims = jwt.verify(
      cookie?.slice(name.length + 1),
      process.env.JWT_SECRET,
      { audience: "restore", algorithms: ["HS256"] },
    );
  } catch {
    return res.status(401).json({ message: "Please log in again." });
  }
  const user = await User.findById(claims.sub);
  if (
    !user?.emailVerified ||
    !require("./access").allowed(user.email) ||
    user.suspended ||
    user.tokenVersion !== claims.version ||
    user.deletionUntil > Date.now() ||
    String(user._id) !== req.body.id
  )
    return res.status(401).json({ message: "Please log in again." });
  res.json({ user: publicUser(user), token: createToken(user) });
}
module.exports = { clear, remember, restore };
