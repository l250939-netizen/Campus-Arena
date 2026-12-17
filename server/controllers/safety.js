const { isObjectIdOrHexString: valid, Types } = require("mongoose");
const User = require("../models/User");
const Session = require("../models/Session");
const Carpool = require("../models/Carpool");
const Review = require("../models/Review");
const { Report, Block, Audit } = require("../models/Safety");
const { isAdmin } = require("../services/admin");
const { resolve, record, disconnect } = require("../services/safety");
const { page } = require("../utils/page");
const missing = (res) => res.status(404).json({ message: "Item unavailable." });
const invalid = (res) =>
  res.status(400).json({ message: "Check the details and try again." });
const text = (value, max) =>
  typeof value === "string" && value.trim().length <= max ? value.trim() : "";

exports.report = async (req, res) => {
  const details = text(req.body.details, 800);
  const category = req.body.category;
  if (
    ![
      "Harassment",
      "Unsafe ride",
      "Spam",
      "Inappropriate content",
      "Other",
    ].includes(category) ||
    details.length < 5
  )
    return invalid(res);
  const target = await resolve(req);
  if (!target) return missing(res);
  const resource = new Types.ObjectId();
  await record(
    req,
    "Report submitted",
    target.subject,
    resource,
    category,
    () => Report.create({ ...target, _id: resource, category, details }),
  );
  res.status(201).json({ message: "Report submitted for campus review." });
};
exports.block = async (req, res) => {
  const target = await resolve(req);
  if (!target) return missing(res);
  const { actor, subject, university, label, resource } = target;
  const person = new Types.ObjectId(String(subject));
  await record(req, "Block", person, resource, null, async () => {
    await Block.updateOne(
      { actor, subject: person, university },
      { $setOnInsert: { label: label + " · " + target.snapshot.slice(0, 80) } },
      { upsert: true },
    );
    await disconnect(req.campus.scope, actor, person);
    await disconnect(req.campus.scope, person, actor);
  });
  res.sendStatus(204);
};
exports.blocks = async (req, res) =>
  res.json(
    await page(
      Block.find({ actor: req.user._id, university: req.user.university })
        .select("label createdAt")
        .sort({ createdAt: -1, _id: -1 }),
      req,
    ),
  );
exports.unblock = async (req, res) => {
  if (!valid(req.params.id)) return invalid(res);
  const block = await Block.findOne({
    _id: req.params.id,
    actor: req.user._id,
    university: req.user.university,
  });
  if (!block) return missing(res);
  await record(req, "Unblock", block.subject, block._id, null, () =>
    Block.deleteOne({ _id: block._id }),
  );
  res.sendStatus(204);
};
exports.dashboard = async (req, res) => {
  const campus = { university: req.user.university };
  const users = req.campus.scope({});
  const [members, suspended, open] = await Promise.all([
    User.countDocuments(users),
    User.countDocuments(req.campus.scope({ suspended: true })),
    Report.countDocuments({ ...campus, status: "Open" }),
  ]);
  res.json({ members, suspended, open });
};
exports.users = async (req, res) => {
  const q = text(req.query.q, 254);
  const filter = q ? (valid(q) ? { _id: q } : { email: q.toLowerCase() }) : {};
  const users = await page(
    User.find(req.campus.scope(filter))
      .select("fullName email emailVerified suspended")
      .sort({ _id: -1 }),
    req,
  );
  res.json(users.map((u) => ({ ...u.toObject(), admin: isAdmin(u) })));
};
exports.reports = async (req, res) => {
  const filter = {
    university: req.user.university,
    status: req.query.closed === "yes" ? { $ne: "Open" } : "Open",
  };
  res.json(
    await page(Report.find(filter).sort({ createdAt: -1, _id: -1 }), req),
  );
};
exports.audit = async (req, res) =>
  res.json(
    await page(
      Audit.find({ university: req.user.university }).sort({
        createdAt: -1,
        _id: -1,
      }),
      req,
    ),
  );

exports.manage = async (req, res) => {
  const { action } = req.body;
  const reason = text(req.body.reason, 200);
  if (
    !valid(req.params.id) ||
    reason.length < 4 ||
    !["Suspend", "Reactivate"].includes(action)
  )
    return invalid(res);
  const user = await User.findOne(req.campus.scope({ _id: req.params.id }));
  if (!user) return missing(res);
  if (user._id.equals(req.user._id) || isAdmin(user))
    return res
      .status(403)
      .json({ message: "Administrator accounts are protected." });
  await record(req, action, user._id, user._id, reason, () =>
    User.updateOne(
      { _id: user._id },
      { $set: { suspended: action === "Suspend" }, $inc: { tokenVersion: 1 } },
    ),
  );
  res.sendStatus(204);
};
exports.moderate = async (req, res) => {
  const { action } = req.body;
  const reason = text(req.body.reason, 200);
  if (!valid(req.params.id) || reason.length < 4) return invalid(res);
  const item = await Report.findOne({
    _id: req.params.id,
    university: req.user.university,
    status: "Open",
  });
  if (!item) return missing(res);
  if (item.subject.equals(req.user._id) || item.actor.equals(req.user._id))
    return res
      .status(403)
      .json({ message: "A different administrator must handle this report." });
  const rules = {
    session: [
      Session,
      "createdBy",
      {
        cancelled: true,
        title: "Session removed by moderator",
        location: "Removed",
        studyDetails: null,
      },
    ],
    ride: [
      Carpool,
      "creator",
      {
        status: "Cancelled",
        area: "Ride removed by moderator",
        notes: "",
        startingLocation: "Removed",
        destination: "Removed",
        stops: [],
      },
    ],
    review: [Review, "reviewer", null],
  };
  if (
    !["Resolve", "Dismiss", "Remove"].includes(action) ||
    (action === "Remove" && !rules[item.kind])
  )
    return invalid(res);
  await record(
    req,
    action + " " + item.kind,
    item.subject,
    item._id,
    reason,
    async () => {
      const claimed = await Report.updateOne(
        { _id: item._id, status: "Open", __v: item.__v },
        {
          $set: {
            status: action === "Dismiss" ? "Dismissed" : "Resolved",
            closedAt: new Date(),
          },
          $inc: { __v: 1 },
        },
      );
      if (!claimed.modifiedCount)
        throw new (require("mongoose").Error.VersionError)(item, item.__v, [
          "status",
        ]);
      try {
        if (action === "Remove") {
          const [model, field, change] = rules[item.kind];
          const filter = req.campus.scope({
            _id: item.resource,
            [field]: item.subject,
          });
          if (change)
            await model.updateOne(filter, { $set: change, $inc: { __v: 1 } });
          else await model.deleteOne(filter);
        }
      } catch (error) {
        await Report.updateOne(
          { _id: item._id },
          { $set: { status: "Open" }, $unset: { closedAt: 1 } },
        );
        throw error;
      }
    },
  );
  res.sendStatus(204);
};
