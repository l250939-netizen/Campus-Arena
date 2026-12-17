const mongoose = require("mongoose");
const { page } = require("../utils/page");
const {
  expired,
  validateCarpoolPayload,
  getApprovedSeatCount,
  view,
} = require("../services/carpool");

exports.list = async (req, res) => {
  const filter = {
    status: { $ne: "Cancelled" },
    departureAt: { $gt: new Date() },
  };
  if (req.query.journeyType) filter.journeyType = String(req.query.journeyType);
  require("../services/search").applySearch(
    filter,
    req.query,
    "area",
    "transportType",
  );
  if (req.user.gender !== "Female")
    filter.$or = [{ passengerPreference: "Anyone" }, { creator: req.user._id }];
  const rides = await page(
    req.campus.Carpool.find(filter)
      .sort({ departureAt: 1, _id: 1 })
      .populate(req.campus.person("creator"))
      .lean(),
    req,
  );
  res.json(rides.map((ride) => view(ride, req.user)));
};

exports.driving = async (req, res) => {
  res.json(
    await page(
      req.campus.Carpool.find({ creator: req.user._id })
        .sort({ createdAt: -1, _id: -1 })
        .populate(req.campus.person("creator"))
        .populate(req.campus.person("requests.user"))
        .lean(),
      req,
    ),
  );
};

exports.bookings = async (req, res) => {
  const rides = await page(
    req.campus.Carpool.find({ "requests.user": req.user._id })
      .sort({ updatedAt: -1, _id: -1 })
      .populate(req.campus.person("creator"))
      .lean(),
    req,
  );
  res.json(rides.map((ride) => view(ride, req.user)));
};

exports.details = async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id))
    return res.status(400).json({ message: "Invalid ID." });
  const ride = await req.campus.Carpool.findOne({
    _id: req.params.id,
    status: { $ne: "Cancelled" },
    departureAt: { $gt: new Date() },
  })
    .populate(req.campus.person("creator"))
    .lean();
  if (
    !ride ||
    (ride.passengerPreference === "Girls Only" &&
      req.user.gender !== "Female" &&
      !ride.creator?._id.equals(req.user._id))
  )
    return res.status(404).json({ message: "Ride unavailable." });
  res.json(view(ride, req.user));
};

exports.withdraw = async (req, res) => {
  const ride = await req.campus.Carpool.findById(req.params.id);
  if (!ride || expired(ride) || ride.status === "Cancelled")
    return res.status(409).json({ message: "Ride unavailable." });
  const entry = ride.requests.find((r) => r.user.equals(req.user._id));
  if (!entry) return res.status(404).json({ message: "Request not found." });
  entry.deleteOne();
  ride.status =
    getApprovedSeatCount(ride) >= ride.seatsAvailable ? "Full" : "Open";
  await ride.save();
  res.json({ message: "Request withdrawn." });
};

exports.create = async (req, res) => {
  const { safe, errors } = validateCarpoolPayload(req.body);

  if (errors.length) {
    return res.status(400).json({ message: errors[0] });
  }

  const carpool = await req.campus.Carpool.create({
    ...safe,
    creator: req.user._id,
    status: "Open",
  });

  return res.status(201).json(carpool);
};

exports.requestSeat = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid carpool ID." });
  }

  const carpool = await req.campus.Carpool.findById(id);
  if (carpool && expired(carpool))
    return res.status(409).json({ message: "This trip has departed." });

  if (!carpool) {
    return res.status(404).json({ message: "Carpool not found." });
  }

  if (carpool.creator.toString() === req.user._id.toString()) {
    return res
      .status(400)
      .json({ message: "You cannot request to join your own carpool." });
  }

  if (carpool.status === "Cancelled") {
    return res
      .status(400)
      .json({ message: "This carpool is no longer active." });
  }

  {
    const approvedSeatCount = getApprovedSeatCount(carpool);
    if (approvedSeatCount >= carpool.seatsAvailable) {
      return res
        .status(400)
        .json({ message: "This carpool has no seats left." });
    }
  }

  const existingRequest = carpool.requests.find(
    (request) => request.user.toString() === req.user._id.toString(),
  );

  if (existingRequest) {
    return res
      .status(400)
      .json({ message: "You already requested to join this carpool." });
  }

  if (
    carpool.passengerPreference === "Girls Only" &&
    req.user.gender !== "Female"
  ) {
    return res.status(403).json({
      message: "This carpool is girls-only. Only female students can join.",
    });
  }

  if (carpool.requests.length >= 100)
    return res.status(409).json({ message: "Request limit reached." });
  carpool.requests.push({
    user: req.user._id,
    status: "pending",
    requestedAt: new Date(),
  });

  await carpool.save();

  return res.json({ message: "Join request sent successfully." });
};

exports.decide = async (req, res) => {
  const { id, requestId } = req.params;
  const { status } = req.body;

  if (
    !mongoose.Types.ObjectId.isValid(id) ||
    !mongoose.Types.ObjectId.isValid(requestId)
  ) {
    return res.status(400).json({ message: "Invalid ID." });
  }

  if (!status || !["approved", "rejected"].includes(status)) {
    return res.status(400).json({ message: "Invalid request status." });
  }

  const carpool = await req.campus.Carpool.findById(id);
  if (carpool && expired(carpool))
    return res.status(409).json({ message: "This trip has departed." });

  if (!carpool) {
    return res.status(404).json({ message: "Carpool not found." });
  }

  if (carpool.creator.toString() !== req.user._id.toString()) {
    return res
      .status(403)
      .json({ message: "Only the creator can manage requests." });
  }

  if (carpool.status === "Cancelled") {
    return res
      .status(409)
      .json({ message: "This carpool has been cancelled." });
  }

  const targetRequest = carpool.requests.id(requestId);

  if (!targetRequest) {
    return res.status(404).json({ message: "Join request not found." });
  }

  if (status === "approved" && targetRequest.status !== "approved") {
    const rider = await req.campus.findRider(targetRequest.user);
    if (
      !rider?.emailVerified ||
      (carpool.passengerPreference === "Girls Only" &&
        rider.gender !== "Female")
    )
      return res.status(409).json({ message: "Rider no longer eligible." });
    const approvedSeatCount = carpool.requests.filter(
      (request) => request.status === "approved",
    ).length;

    if (approvedSeatCount >= carpool.seatsAvailable) {
      return res
        .status(400)
        .json({ message: "This carpool has reached capacity." });
    }
  }

  targetRequest.status = status;

  {
    const approvedCount = carpool.requests.filter(
      (request) => request.status === "approved",
    ).length;
    carpool.status = approvedCount >= carpool.seatsAvailable ? "Full" : "Open";
  }

  await carpool.save();

  return res.json({ message: `Request ${status}.` });
};

exports.edit = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid carpool ID." });
  }

  const carpool = await req.campus.Carpool.findById(id);
  if (carpool && expired(carpool))
    return res.status(409).json({ message: "This trip has departed." });

  if (!carpool) {
    return res.status(404).json({ message: "Carpool not found." });
  }

  if (carpool.creator.toString() !== req.user._id.toString()) {
    return res
      .status(403)
      .json({ message: "You can only edit your own carpool." });
  }

  if (carpool.status === "Cancelled") {
    return res
      .status(409)
      .json({ message: "This carpool has been cancelled." });
  }

  const { safe, errors } = validateCarpoolPayload({
    ...carpool.toObject(),
    ...req.body,
  });

  if (errors.length) {
    return res.status(400).json({ message: errors[0] });
  }

  const approvedCount = getApprovedSeatCount(carpool);
  if (
    carpool.requests.length &&
    (safe.passengerPreference !== carpool.passengerPreference ||
      safe.transportType !== carpool.transportType ||
      safe.departureAt.getTime() !== carpool.departureAt.getTime() ||
      safe.startingLocation !== carpool.startingLocation ||
      safe.destination !== carpool.destination ||
      safe.area !== (carpool.area || "") ||
      JSON.stringify(safe.stops) !== JSON.stringify(carpool.stops) ||
      safe.fareAmount !== carpool.fareAmount ||
      safe.fareType !== carpool.fareType)
  )
    return res.status(409).json({
      message:
        "Trip terms are locked after a request. Cancel and repost to change them.",
    });
  if (safe.seatsAvailable < approvedCount) {
    return res.status(400).json({
      message: "Capacity cannot be lower than the approved passenger count.",
    });
  }
  Object.assign(carpool, safe);
  carpool.status = approvedCount >= safe.seatsAvailable ? "Full" : "Open";
  await carpool.save();

  return res.json({ message: "Carpool updated successfully.", carpool });
};

exports.cancel = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: "Invalid carpool ID." });
  }

  const carpool = await req.campus.Carpool.findById(id);
  if (carpool && expired(carpool))
    return res.status(409).json({ message: "This trip has departed." });

  if (!carpool) {
    return res.status(404).json({ message: "Carpool not found." });
  }

  if (carpool.creator.toString() !== req.user._id.toString()) {
    return res
      .status(403)
      .json({ message: "You can only cancel your own carpool." });
  }

  carpool.status = "Cancelled";
  await carpool.save();
  return res.json({
    message:
      "Carpool cancelled. Riders can see the cancellation in their requests.",
  });
};
