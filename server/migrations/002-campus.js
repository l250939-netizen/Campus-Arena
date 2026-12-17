// All records predating university support belong to the founding campus.
exports.up = async function up(mongoose) {
  for (const name of ["User", "Session", "Carpool", "Review"]) {
    await mongoose
      .model(name)
      .collection.updateMany(
        { university: { $exists: false } },
        { $set: { university: "FAST Islamabad" } },
      );
  }
};
