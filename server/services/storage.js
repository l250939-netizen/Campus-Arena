const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

// Private, write-once objects. No user filenames or public serving.
function createStorage(provider) {
  function checked(key) {
    if (typeof key !== "string" || !/^[a-f0-9-]{36}$/.test(key))
      throw Error("Invalid storage key");
    return key;
  }
  return {
    async put(bytes) {
      if (!Buffer.isBuffer(bytes) || bytes.length > 5 * 1024 * 1024)
        throw Error("Expected a buffer up to 5 MiB");
      const key = randomUUID();
      await provider.write(key, bytes);
      return key;
    },
    get: (key) => provider.read(checked(key)),
    remove: (key) => provider.remove(checked(key)),
  };
}
function localStorage(directory = path.resolve(__dirname, "../.data")) {
  return createStorage({
    async write(key, bytes) {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      await fs.writeFile(path.join(directory, key), bytes, {
        flag: "wx",
        mode: 0o600,
      });
    },
    read: (key) => fs.readFile(path.join(directory, key)),
    remove: (key) => fs.rm(path.join(directory, key), { force: true }),
  });
}
module.exports = { createStorage, localStorage };
