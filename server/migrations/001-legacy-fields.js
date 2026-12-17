exports.up = async function up(mongoose) {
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
};
