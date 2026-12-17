const DEFAULT_LOCAL_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function parseOrigins(originValue) {
  if (!originValue) {
    return DEFAULT_LOCAL_ORIGINS;
  }

  return originValue
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function resolveAllowedOrigins() {
  const envMode = (process.env.NODE_ENV || "development").toLowerCase();
  const configuredOrigins = process.env.CLIENT_ORIGIN || "";

  if (envMode === "production") {
    return parseOrigins(
      configuredOrigins || process.env.APP_URL || DEFAULT_LOCAL_ORIGINS[0],
    );
  }

  return parseOrigins(configuredOrigins || DEFAULT_LOCAL_ORIGINS.join(","));
}

function getServerConfig() {
  const envMode = (process.env.NODE_ENV || "development").toLowerCase();
  const isProduction = envMode === "production";

  return {
    isProduction,
    port: Number(process.env.PORT || (isProduction ? 8080 : 5000)),
    appUrl:
      process.env.APP_URL ||
      (isProduction ? "https://campusarena.app" : "http://localhost:5173"),
    apiUrl:
      process.env.API_URL ||
      (isProduction
        ? process.env.APP_URL || "https://campusarena.app"
        : "http://localhost:5000"),
    allowedOrigins: resolveAllowedOrigins(),
  };
}

function validateDeployment(config) {
  if (!["production", "development"].includes(process.env.NODE_ENV))
    throw Error("Set NODE_ENV explicitly to production or development");
  if (!process.env.JWT_SECRET || !process.env.MONGO_URI)
    throw Error("Missing database or signing configuration");
  require("./services/access").validate();
  if (!config.isProduction) return;
  if (
    process.env.JWT_SECRET.length < 32 ||
    new Set(process.env.JWT_SECRET).size < 12
  )
    throw Error("Set a random JWT_SECRET of at least 32 characters");
  for (const key of [
    "APP_URL",
    ...require("./services/email").requiredSettings,
    "SUPPORT_EMAIL",
  ]) {
    if (
      !process.env[key] ||
      /your-google-app-password|your-email@gmail/.test(process.env[key])
    )
      throw Error("Missing production setting " + key);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.SUPPORT_EMAIL))
    throw Error("Invalid support address");
  for (const value of [
    config.appUrl,
    config.apiUrl,
    ...config.allowedOrigins,
  ]) {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.origin !== value ||
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      throw Error("Production URLs must be bare public HTTPS origins");
  }
  if (!config.allowedOrigins.includes(config.appUrl))
    throw Error("Allow APP_URL in CLIENT_ORIGIN");
}

module.exports = {
  validateDeployment,
  DEFAULT_LOCAL_ORIGINS,
  parseOrigins,
  resolveAllowedOrigins,
  getServerConfig,
};
