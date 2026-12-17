const jwt = require("jsonwebtoken");
const User = require("../models/User");

async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Please log in to continue.",
      });
    }

    const token = authHeader.split(" ")[1];

    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    if (typeof decoded.userId !== "string" || decoded.aud)
      return res.status(401).json({ message: "Invalid login." });

    const user = await User.findById(decoded.userId);

    if (
      !user ||
      !require("../services/access").allowed(user.email) ||
      user.suspended ||
      user.deletionUntil > Date.now() ||
      (decoded.version ?? 0) !== user.tokenVersion
    ) {
      return res.status(401).json({
        message: "Account not found.",
      });
    }

    req.user = user;

    next();
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) return next(error);
    return res.status(401).json({
      message: "Invalid or expired login. Please log in again.",
    });
  }
}

module.exports = authMiddleware;
