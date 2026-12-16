const mongoose = require("mongoose");
const app = require("./app");
const { getServerConfig, validateDeployment } = require("./config");
const { verifySmtpConnection } = require("./utils/smtpService");

async function checkIndexes() {
  for (const model of Object.values(mongoose.models)) {
    const { toCreate } = await model.diffIndexes();
    if (toCreate.length)
      throw Error("Run the database migration for " + model.modelName);
  }
}

async function startServer() {
  const config = getServerConfig();
  validateDeployment(config);
  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: !config.isProduction,
  });
  if (config.isProduction) {
    await checkIndexes();
  }
  app.locals.smtpReady = await verifySmtpConnection();
  if (config.isProduction && !app.locals.smtpReady)
    throw Error("SMTP unavailable");
  const monitor = setInterval(async () => {
    app.locals.smtpReady = await verifySmtpConnection();
    try {
      if (app.locals.smtpReady)
        await require("./utils/reportDelivery").retryReports();
      const pending = await mongoose
        .model("BugReport")
        .countDocuments({ delivered: false, status: "Open" });
      if (pending) console.warn("Undelivered support reports", pending);
    } catch {
      console.error("Support monitoring unavailable");
    }
  }, 300000);
  const server = app.listen(
    config.port,
    config.isProduction ? "0.0.0.0" : "127.0.0.1",
    () => console.log("CampusArena listening on port", config.port),
  );
  function shutdown() {
    app.locals.draining = true;
    clearInterval(monitor);
    setTimeout(() => process.exit(1), 20000).unref();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  return server;
}
if (require.main === module)
  startServer().catch((error) => {
    console.error(
      "Startup failed",
      error.name,
      error.name === "Error" ? error.message : error.code,
    );
    process.exit(1);
  });
module.exports = { startServer, checkIndexes };
