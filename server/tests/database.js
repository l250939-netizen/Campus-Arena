process.env.NODE_ENV = "test";
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
let instance;
exports.start = async () => {
  const cached = require("path").resolve(
    __dirname,
    "../node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe",
  );
  const binary = { version: "8.2.6" };
  if (process.platform === "win32" && require("fs").existsSync(cached))
    binary.systemBinary = cached;
  instance = await MongoMemoryServer.create({ binary });
  await mongoose.connect(instance.getUri("arena_test"), {
    serverSelectionTimeoutMS: 5000,
  });
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
};
exports.clear = async () => {
  if (!instance || mongoose.connection.name !== "arena_test")
    throw Error("Expected isolated database");
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.deleteMany({})),
  );
};
exports.stop = async () => {
  await mongoose.disconnect();
  await instance?.stop();
};
