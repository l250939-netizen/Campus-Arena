const express = require("express");
const mongoose = require("mongoose");
const authMiddleware = require("../middleware/authMiddleware");
const requireVerifiedUser = require("../middleware/requireVerifiedUser");
const Carpool = require("../models/Carpool");

const router = express.Router();
const { page } = require("../utils/page");
const User = require("../models/User");
router.use(authMiddleware, requireVerifiedUser);
function expired(ride) {
  return !ride.departureAt || ride.departureAt <= new Date();
}

function formatCarpoolPayload(payload) {
  const cleaned = {
    area:
      typeof payload.area === "string" ? payload.area.trim().slice(0, 60) : "",
    journeyType: payload.journeyType,
    startingLocation:
      typeof payload.startingLocation === "string"
        ? payload.startingLocation.trim()
        : "",
    destination:
      typeof payload.destination === "string" ? payload.destination.trim() : "",
    stops: Array.isArray(payload.stops)
      ? payload.stops
          .map((stop) => (typeof stop === "string" ? stop.trim() : ""))
          .filter(Boolean)
      : [],
    journeyDate: payload.journeyDate,
    departureTime:
      typeof payload.departureTime === "string"
        ? payload.departureTime.trim()
        : "",
    transportType: payload.transportType,
    seatsAvailable: Number(payload.seatsAvailable || 0),
    fareType: payload.fareType,
    fareAmount: Number(payload.fareAmount || 0),
    notes: typeof payload.notes === "string" ? payload.notes.trim() : "",
    passengerPreference: payload.passengerPreference,
  };

  return cleaned;
}

function validateCarpoolPayload(payload) {
  const errors = [];
  const safe = formatCarpoolPayload(payload);

  if (!safe.journeyType || !["From Uni", "To Uni"].includes(safe.journeyType)) {
    errors.push("Journey type is required.");
  }

  if (!safe.startingLocation) {
    errors.push("Starting location is required.");
  }

  if (!safe.destination) {
    errors.push("Destination is required.");
  }

  if (!safe.journeyDate) {
    errors.push("Journey date is required.");
  }

  if (!safe.departureTime) {
    errors.push("Departure time is required.");
  }

  if (
    !safe.transportType ||
    !["Bike", "Car", "Split InDrive"].includes(safe.transportType)
  ) {
    errors.push("Transport type is required.");
  }

  if (
    !safe.fareType ||
    !["Set Fare", "Decide in Person"].includes(safe.fareType)
  ) {
    errors.push("Please choose a fare option.");
  }

  if (
    safe.fareType === "Set Fare" &&
    (!Number.isFinite(safe.fareAmount) || safe.fareAmount <= 0)
  ) {
    errors.push("Enter a valid fare amount.");
  }

  if (
    safe.transportType === "Car" &&
    (safe.seatsAvailable < 1 || !Number.isSafeInteger(safe.seatsAvailable))
  ) {
    errors.push("Car pool offers must include at least 1 available seat.");
  }

  if (
    !safe.passengerPreference ||
    !["Girls Only", "Anyone"].includes(safe.passengerPreference)
  ) {
    errors.push("Passenger preference is required.");
  }

  if (safe.transportType !== "Car")
    safe.seatsAvailable = safe.transportType === "Bike" ? 1 : 3;
  if (
    safe.seatsAvailable > 8 ||
    safe.stops.length > 12 ||
    safe.fareAmount > 100000 ||
    [safe.startingLocation, safe.destination, ...safe.stops].some(
      (text) => text.length > 120,
    ) ||
    safe.notes.length > 500
  )
    errors.push("Check seat, fare and route limits.");
  const day =
    safe.journeyDate instanceof Date
      ? safe.journeyDate.toISOString().slice(0, 10)
      : safe.journeyDate;
  safe.departureAt = new Date(day + "T" + safe.departureTime + ":00+05:00");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(safe.departureTime) ||
    !(safe.departureAt > new Date()) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    errors.push("Choose a valid future departure in Islamabad time.");
  return { safe, errors };
}

function getApprovedSeatCount(carpool) {
  return (carpool.requests || []).filter(
    (request) => request.status === "approved",
  ).length;
}

function view(ride, user) {
  const {
    creator,
    requests,
    notes,
    stops,
    startingLocation,
    destination,
    _id,
    journeyType,
    journeyDate,
    departureAt,
    departureTime,
    area,
    transportType,
    seatsAvailable,
    fareType,
    fareAmount,
    passengerPreference,
    status,
  } = ride;
  const details = {
    _id,
    journeyType,
    journeyDate,
    departureAt,
    departureTime,
    area,
    transportType,
    seatsAvailable,
    fareType,
    fareAmount,
    passengerPreference,
    status,
  };
  const owner = creator?._id.equals(user._id);
  const request = requests.find((entry) => entry.user.equals(user._id));
  const approved =
    request?.status === "approved" && ride.status !== "Cancelled";
  return {
    ...details,
    owner,
    requestStatus: request?.status,
    approvedSeatCount: getApprovedSeatCount(ride),
    ...(owner || approved
      ? { creator, startingLocation, destination, notes, stops }
      : {}),
  };
}

router.get("/", async (req, res) => {
  const filter = {
    status: { $ne: "Cancelled" },
    departureAt: { $gt: new Date() },
  };
  if (req.query.journeyType) filter.journeyType = String(req.query.journeyType);
  if (req.user.gender !== "Female")
    filter.$or = [{ passengerPreference: "Anyone" }, { creator: req.user._id }];
  const rides = await page(
    Carpool.find(filter)
      .sort({ departureAt: 1, _id: 1 })
      .populate("creator", "fullName")
      .lean(),
    req,
  );
  res.json(rides.map((ride) => view(ride, req.user)));
});

router.get("/my", async (req, res) => {
  res.json(
    await page(
      Carpool.find({ creator: req.user._id })
        .sort({ createdAt: -1, _id: -1 })
        .populate("creator", "fullName")
        .populate("requests.user", "fullName")
        .lean(),
      req,
    ),
  );
});

router.get("/bookings", async (req, res) => {
  const rides = await page(
    Carpool.find({ "requests.user": req.user._id })
      .sort({ updatedAt: -1, _id: -1 })
      .populate("creator", "fullName")
      .lean(),
    req,
  );
  res.json(rides.map((ride) => view(ride, req.user)));
});

router.get("/:id", async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id))
    return res.status(400).json({ message: "Invalid ID." });
  const ride = await Carpool.findOne({
    _id: req.params.id,
    status: { $ne: "Cancelled" },
    departureAt: { $gt: new Date() },
  })
    .populate("creator", "fullName")
    .lean();
  if (
    !ride ||
    (ride.passengerPreference === "Girls Only" &&
      req.user.gender !== "Female" &&
      !ride.creator?._id.equals(req.user._id))
  )
    return res.status(404).json({ message: "Ride unavailable." });
  res.json(view(ride, req.user));
});

router.delete("/:id/request", async (req, res) => {
  const ride = await Carpool.findById(req.params.id);
  if (!ride || expired(ride) || ride.status === "Cancelled")
    return res.status(409).json({ message: "Ride unavailable." });
  const entry = ride.requests.find((r) => r.user.equals(req.user._id));
  if (!entry) return res.status(404).json({ message: "Request not found." });
  entry.deleteOne();
  ride.status =
    getApprovedSeatCount(ride) >= ride.seatsAvailable ? "Full" : "Open";
  await ride.save();
  res.json({ message: "Request withdrawn." });
});

router.post("/", async (req, res) => {
  try {
    const { safe, errors } = validateCarpoolPayload(req.body);

    if (errors.length) {
      return res.status(400).json({ message: errors[0] });
    }

    const carpool = await Carpool.create({
      ...safe,
      creator: req.user._id,
      status: "Open",
    });

    return res.status(201).json(carpool);
  } catch (error) {
    console.error("Carpool create error:", error.name, res.get("X-Request-Id"));
    return res.status(400).json({ message: "Failed to create carpool." });
  }
});

router.post("/:id/request", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid carpool ID." });
    }

    const carpool = await Carpool.findById(id);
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
      return res
        .status(403)
        .json({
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
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The carpool changed. Refresh and try again." });
    }
    console.error("Request join error:", error.name, res.get("X-Request-Id"));
    return res.status(500).json({ message: "Failed to request a join." });
  }
});

router.patch("/:id/requests/:requestId", async (req, res) => {
  try {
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

    const carpool = await Carpool.findById(id);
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
      const rider = await User.findById(targetRequest.user);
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
      carpool.status =
        approvedCount >= carpool.seatsAvailable ? "Full" : "Open";
    }

    await carpool.save();

    return res.json({ message: `Request ${status}.` });
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The carpool changed. Refresh and try again." });
    }
    console.error(
      "Manage carpool request error:",
      error.name,
      res.get("X-Request-Id"),
    );
    return res
      .status(500)
      .json({ message: "Failed to update request status." });
  }
});

router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid carpool ID." });
    }

    const carpool = await Carpool.findById(id);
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
      return res
        .status(409)
        .json({
          message:
            "Trip terms are locked after a request. Cancel and repost to change them.",
        });
    if (safe.seatsAvailable < approvedCount) {
      return res
        .status(400)
        .json({
          message:
            "Capacity cannot be lower than the approved passenger count.",
        });
    }
    Object.assign(carpool, safe);
    carpool.status = approvedCount >= safe.seatsAvailable ? "Full" : "Open";
    await carpool.save();

    return res.json({ message: "Carpool updated successfully.", carpool });
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The carpool changed. Refresh and try again." });
    }
    console.error("Update carpool error:", error.name, res.get("X-Request-Id"));
    return res.status(500).json({ message: "Failed to update carpool." });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid carpool ID." });
    }

    const carpool = await Carpool.findById(id);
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
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The carpool changed. Refresh and try again." });
    }
    console.error("Delete carpool error:", error.name, res.get("X-Request-Id"));
    return res.status(500).json({ message: "Failed to cancel carpool." });
  }
});

module.exports = router;
