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

module.exports = {
  expired,
  validateCarpoolPayload,
  getApprovedSeatCount,
  view,
};
