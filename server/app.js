const express = require("express");
const cors = require("cors");
if (process.env.NODE_ENV !== "test") require("dotenv").config();

const { getServerConfig } = require("./config");

const app = express();
const config = getServerConfig();
const path = require("node:path");
const mongoose = require("mongoose");
app.disable("x-powered-by");
if (process.env.TRUSTED_PROXY)
  app.set("trust proxy", process.env.TRUSTED_PROXY);
app.use((req, res, next) => {
  res.set("X-Request-Id", require("node:crypto").randomUUID());
  res.set("Referrer-Policy", "no-referrer");
  res.set("X-Content-Type-Options", "nosniff");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; connect-src 'self' " +
      new URL(config.apiUrl).origin,
  );
  if (req.path.startsWith("/api")) res.set("Cache-Control", "no-store");
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      if (config.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      if (config.isProduction) {
        return callback(
          Object.assign(new Error("Origin rejected"), { status: 403 }),
        );
      }

      return callback(null, true);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(express.json({ limit: "24kb" }));
app.get("/api", async (req, res) => {
  try {
    if (
      mongoose.connection.readyState !== 1 ||
      app.locals.draining ||
      (config.isProduction && !app.locals.smtpReady)
    )
      throw Error();
    await mongoose.connection.db.admin().ping({ timeoutMS: 2000 });
    res.json({ ready: true });
  } catch {
    res.status(503).json({ ready: false });
  }
});
app.use(
  "/api",
  (req, res, next) => {
    if (["POST", "PATCH", "PUT"].includes(req.method)) {
      if (req.body === undefined) req.body = {};
      if (!req.body || Array.isArray(req.body) || typeof req.body !== "object")
        return res.status(400).json({ message: "Expected a JSON object." });
    }
    next();
  },
  require("./middleware/quota"),
);

const sessionRoutes = require("./routes/sessionRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const authRoutes = require("./routes/authRoutes");
const carpoolRoutes = require("./routes/carpoolRoutes");
const supportRoutes = require("./routes/supportRoutes");

app.use("/api/auth", authRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/reviews", reviewRoutes);
// Rewards are paused on main; preserve the route for later reactivation.
// app.use("/api/rewards", require("./routes/rewardRoutes"));
app.use("/api/carpools", carpoolRoutes);
app.use("/api/support", supportRoutes);

app.use("/api", (req, res) =>
  res.status(404).json({ message: "Route not found." }),
);
const dist = path.resolve(__dirname, "../client/dist");
app.use(express.static(dist, { index: false }));
app.get(
  ["/", "/verify-email", "/verify-email-result", "/reset-password"],
  (req, res) => res.sendFile(path.join(dist, "index.html")),
);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.name === "VersionError"
      ? 409
      : ["ValidationError", "CastError"].includes(error.name)
        ? 400
        : [400, 403, 404, 413, 415].includes(error.status)
          ? error.status
          : 503;
  console.error("Request failed", res.get("X-Request-Id"), error.name, status);
  res
    .status(status)
    .json({
      message:
        status === 503
          ? "Service temporarily unavailable."
          : status === 409
            ? "Record changed. Refresh and retry."
            : "Request rejected.",
    });
});

module.exports = app;
