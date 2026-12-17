// Explicit release step. Never drop existing collections or indexes.
const mongoose = require("mongoose");
require("./app");
async function migrate() {
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  await migrateConnected();
}
async function migrateConnected() {
  const history = mongoose.connection.collection("schema_migrations");
  for (const id of ["001-legacy-fields", "002-campus"]) {
    if (await history.findOne({ _id: id })) continue;
    await require("./migrations/" + id).up(mongoose);
    await history.insertOne({ _id: id, appliedAt: new Date() });
  }
  for (const model of Object.values(mongoose.models))
    await model.createIndexes();
}
module.exports = { migrateConnected };
if (require.main === module)
  migrate()
    .catch((err) => {
      console.error("Migration failed", err.name, err.code || err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
