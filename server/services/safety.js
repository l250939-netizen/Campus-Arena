const { Audit } = require("../models/Safety");
const { isObjectIdOrHexString: valid } = require("mongoose");
const Session = require("../models/Session");
const removeRider = require("./removeRider");

// Resolve a visible activity to its owner without returning their private ID.
async function resolve(req) {
  const { kind, resource, member } = req.body;
  if (!valid(resource) || (member !== undefined && !valid(member))) return null;
  const id = req.user._id;
  let subject, snapshot, label;
  if (kind === "session" || kind === "participant") {
    const s = await req.campus.Session.findOne({
      _id: resource,
      cancelled: { $ne: true },
    });
    if (!s) return null;
    const host = s.createdBy.equals(id);
    if (kind === "participant") {
      if (!host || !s.participants.some((p) => p.equals(member))) return null;
      subject = member;
    } else {
      if (
        !s.participants.some((p) => p.equals(id)) &&
        ((s.audience !== "All" && req.user.gender !== "Female") ||
          +s.startTime + s.durationMinutes * 60000 <= Date.now())
      )
        return null;
      subject = s.createdBy;
    }
    label = kind === "participant" ? "Participant" : "Host";
    snapshot = s.title;
  } else if (kind === "ride" || kind === "rider") {
    const r = await req.campus.Carpool.findById(resource);
    if (!r) return null;
    if (kind === "rider") {
      if (
        !r.creator.equals(id) ||
        !r.requests.some((q) => q.user.equals(member))
      )
        return null;
      subject = member;
    } else {
      if (
        !r.requests.some((q) => q.user.equals(id)) &&
        (r.status === "Cancelled" ||
          r.departureAt <= new Date() ||
          (r.passengerPreference === "Girls Only" &&
            req.user.gender !== "Female"))
      )
        return null;
      subject = r.creator;
    }
    label = kind === "rider" ? "Passenger" : "Driver";
    snapshot = r.area + " · " + r.journeyType;
  } else if (kind === "review") {
    const review = await req.campus.Review.findById(resource);
    if (
      !review ||
      !(await req.campus.Session.findOne({
        _id: review.session,
        cancelled: { $ne: true },
        $or: [{ createdBy: id }, { participants: id }],
      }))
    )
      return null;
    subject = review.reviewer;
    snapshot = review.rating + " / 5 · " + review.comment;
    label = "Reviewer";
  } else return null;
  if (!subject || id.equals(subject) || !(await req.campus.findRider(subject)))
    return null;
  return {
    actor: id,
    subject,
    kind,
    resource,
    university: req.user.university,
    snapshot: String(snapshot).slice(0, 600),
    label,
  };
}
async function record(req, action, subject, resource, reason, operation) {
  const entry = await Audit.create({
    actor: req.user._id,
    university: req.user.university,
    action,
    subject,
    resource,
    reason,
  });
  try {
    const result = await operation();
    await Audit.updateOne(
      { _id: entry._id },
      { $set: { outcome: "Completed" } },
    );
    return result;
  } catch (error) {
    await Audit.updateOne(
      { _id: entry._id },
      { $set: { outcome: "Check state" } },
    );
    throw error;
  }
}
async function disconnect(scope, host, member) {
  await Session.updateMany(scope({ createdBy: host, participants: member }), {
    $pull: { participants: member, attendance: { user: member } },
    $inc: { __v: 1 },
  });
  await removeRider(scope({ creator: host, "requests.user": member }), member);
}
module.exports = { resolve, record, disconnect };
