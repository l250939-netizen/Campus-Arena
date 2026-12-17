// Small deployments only. Quiesce writes and restore into an empty database.
const { MongoClient, BSON } = require("mongoose").mongo;
const {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} = require("node:crypto");
const fs = require("node:fs/promises");
const limit = 64 * 1024 * 1024;
function key(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || ""))
    throw Error("Expected a 32-byte hex backup key");
  return Buffer.from(value, "hex");
}
async function backup(db, file, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  const parts = [iv];
  let size = 0,
    documents = 0;
  function add(entry) {
    const bytes = BSON.serialize(entry);
    size += bytes.length;
    if (size > limit)
      throw Error("Backup exceeds 64 MiB. Use MongoDB Database Tools.");
    parts.push(cipher.update(bytes));
  }
  add({ format: "CampusArena-v1" });
  for (const item of await db.listCollections().toArray()) {
    if (item.name.startsWith("system.")) continue;
    if (item.type !== "collection" || Object.keys(item.options || {}).length)
      throw Error("Unsupported collection options");
    const collection = db.collection(item.name);
    const indexes = (await collection.indexes())
      .filter((i) => i.name !== "_id_")
      .map((i) => {
        const index = { ...i };
        delete index.v;
        delete index.ns;
        return index;
      });
    add({ name: item.name, indexes });
    for await (const doc of collection.find({}, { raw: true })) {
      add({ doc });
      documents++;
    }
  }
  parts.push(cipher.final(), cipher.getAuthTag());
  await fs.writeFile(file, Buffer.concat(parts), { flag: "wx", mode: 0o600 });
  return documents;
}
async function restore(db, file, secret) {
  if (await db.listCollections().hasNext())
    throw Error("Restore requires an empty database");
  if ((await fs.stat(file)).size > limit + 28) throw Error("Oversized archive");
  const archive = await fs.readFile(file);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(secret),
    archive.subarray(0, 12),
  );
  decipher.setAuthTag(archive.subarray(-16));
  // Authenticate the entire archive before creating any collections.
  const data = Buffer.concat([
    decipher.update(archive.subarray(12, -16)),
    decipher.final(),
  ]);
  let offset = 0;
  function next() {
    const length = data.readInt32LE(offset);
    if (length < 5 || offset + length > data.length)
      throw Error("Invalid archive");
    const entry = BSON.deserialize(data.subarray(offset, offset + length), {
      promoteBuffers: true,
    });
    offset += length;
    return entry;
  }
  if (next().format !== "CampusArena-v1") throw Error("Unknown archive");
  let collection,
    documents = 0,
    batch = [];
  async function flush() {
    if (batch.length) await collection.insertMany(batch);
    batch = [];
  }
  while (offset < data.length) {
    const entry = next();
    if (entry.name) {
      await flush();
      collection = await db.createCollection(entry.name);
      if (entry.indexes.length) await collection.createIndexes(entry.indexes);
    } else {
      batch.push(BSON.deserialize(entry.doc, { promoteValues: false }));
      documents++;
      if (batch.length === 100) await flush();
    }
  }
  await flush();
  return documents;
}
module.exports = { backup, restore };
if (require.main === module) {
  async function run() {
    const [mode, file] = process.argv.slice(2);
    const uri =
      process.env[
        mode === "backup" ? "BACKUP_SOURCE_URI" : "RESTORE_TARGET_URI"
      ];
    if (
      !["backup", "restore"].includes(mode) ||
      !uri ||
      !file?.endsWith(".arena-backup")
    )
      throw Error("Check operation, explicit URI and filename");
    const client = new MongoClient(uri, {
      maxPoolSize: 2,
      serverSelectionTimeoutMS: 6000,
    });
    try {
      const db = client.db();
      if (["admin", "local", "config", "test"].includes(db.databaseName))
        throw Error("Use a dedicated named database");
      console.log(
        mode,
        await module.exports[mode](db, file, process.env.BACKUP_KEY),
        "documents",
      );
    } finally {
      await client.close();
    }
  }
  run().catch((error) => {
    console.error(
      "Backup operation failed",
      error.name,
      error.code || "Check settings, archive and database",
    );
    process.exitCode = 1;
  });
}
