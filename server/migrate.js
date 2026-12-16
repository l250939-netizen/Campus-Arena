// Explicit release step. Never drop existing collections or indexes.
const mongoose = require("mongoose");
require("./app");
async function migrate() {
  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  await migrateConnected();
}
async function migrateConnected() {
  const Carpool = mongoose.model("Carpool");
  for await (const ride of Carpool.find({ departureAt: null })
    .lean()
    .cursor()) {
    const date = ride.journeyDate.toISOString().slice(0, 10);
    const departureAt = new Date(date + "T" + ride.departureTime + ":00+05:00");
    if (!Number.isFinite(departureAt.getTime()))
      throw Error("Invalid departure for " + ride._id);
    const seatsAvailable =
      ride.transportType === "Car"
        ? ride.seatsAvailable
        : ride.transportType === "Bike"
          ? 1
          : 3;
    const taken = ride.requests.filter((r) => r.status === "approved").length;
    if (taken > seatsAvailable && ride.status !== "Cancelled")
      throw Error("Review overbooked ride " + ride._id);
    await Carpool.updateOne(
      { _id: ride._id, departureAt: null },
      {
        $set: {
          departureAt,
          seatsAvailable,
          status:
            ride.status === "Cancelled"
              ? "Cancelled"
              : taken >= seatsAvailable
                ? "Full"
                : "Open",
        },
      },
    );
  }
  await mongoose
    .model("User")
    .updateMany({ tokenVersion: null }, { $set: { tokenVersion: 0 } });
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
