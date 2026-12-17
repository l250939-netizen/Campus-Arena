const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { publicUser } = require("../services/auth");
const { page } = require("../utils/page");
const reputation = require("../services/reputation");
const { summary } = require("../services/session");

exports.profile = async (req, res) => {
  const ratings = await reputation(req.campus, [req.user._id]);
  res.json({
    user: publicUser(req.user),
    rating: ratings.get(String(req.user._id)) || null,
  });
};
exports.edit = async (req, res) => {
  const { fullName, bio } = req.body;
  if (
    typeof fullName !== "string" ||
    !fullName.trim() ||
    fullName.trim().length > 100 ||
    typeof bio !== "string" ||
    bio.length > 200
  )
    return res
      .status(400)
      .json({ message: "Enter a name and a bio of up to 200 characters." });
  const user = await User.findOneAndUpdate(
    {
      _id: req.user._id,
      $or: [{ deletionUntil: null }, { deletionUntil: { $lte: new Date() } }],
    },
    { $set: { fullName: fullName.trim(), bio: bio.trim() } },
    { returnDocument: "after", runValidators: true },
  );
  if (!user) return res.sendStatus(401);
  res.json({ user: publicUser(user) });
};
exports.remove = async (req, res) => {
  const password = req.body?.password;
  const user = await User.findById(req.user._id).select("+passwordHash");
  if (
    !user ||
    typeof password !== "string" ||
    Buffer.byteLength(password) > 72 ||
    !(await bcrypt.compare(password, user.passwordHash))
  )
    return res.status(403).json({ message: "Check your current password." });
  await require("../services/safety").record(
    req,
    "Delete account",
    user._id,
    user._id,
    null,
    () => require("../services/deleteAccount")(user, req.campus),
  );
  require("../services/remember").clear(res);
  res.sendStatus(204);
};
exports.activity = async (req, res) => {
  const id = req.user._id;
  const now = new Date();
  const { Session, Carpool } = req.campus;
  if (req.query.tab === "rides") {
    const rides = await page(
      Carpool.find({
        $and: [
          { $or: [{ creator: id }, { "requests.user": id }] },
          { $or: [{ status: "Cancelled" }, { departureAt: { $lte: now } }] },
        ],
      }).sort({ departureAt: -1, _id: -1 }),
      req,
    );
    return res.json(
      rides.map((ride) => ({
        _id: ride._id,
        title: ride.area + " · " + ride.journeyType,
        startTime: ride.departureAt,
        role: ride.creator.equals(id)
          ? "Driver"
          : ride.requests.find((r) => r.user.equals(id))?.status,
        cancelled: ride.status === "Cancelled",
      })),
    );
  }
  const history = req.query.tab === "past";
  const end = {
    $add: ["$startTime", { $multiply: ["$durationMinutes", 60000] }],
  };
  const filter = history
    ? {
        $and: [
          { $or: [{ participants: id }, { createdBy: id }] },
          { $or: [{ cancelled: true }, { $expr: { $lte: [end, now] } }] },
        ],
      }
    : {
        participants: id,
        cancelled: { $ne: true },
        $expr: { $gt: [end, now] },
      };
  const sessions = await page(
    Session.find(filter).sort({
      startTime: history ? -1 : 1,
      _id: history ? -1 : 1,
    }),
    req,
  );
  res.json(
    sessions.map((s) => ({
      ...summary(s, req.user),
      role: s.createdBy.equals(id)
        ? "Host"
        : s.attendance.some((a) => a.user.equals(id) && a.present)
          ? "Attended"
          : "Participant",
      cancelled: s.cancelled,
    })),
  );
};

// One current update per activity. Do not copy private rosters into an inbox.
exports.notifications = async (req, res) => {
  const id = req.user._id;
  const recent = (query) => query.sort({ updatedAt: -1, _id: -1 }).limit(24);
  const [sessions, rides, reviews] = await Promise.all([
    recent(
      req.campus.Session.find({
        $or: [{ participants: id }, { createdBy: id }],
      }).select("title updatedAt createdBy participants attendance cancelled"),
    ),
    recent(
      req.campus.Carpool.find({
        $or: [{ creator: id }, { "requests.user": id }],
      }).select("area updatedAt status creator requests.user requests.status"),
    ),
    require("../models/Session").aggregate([
      { $match: req.campus.scope({ createdBy: id }) },
      {
        $lookup: {
          from: "reviews",
          localField: "_id",
          foreignField: "session",
          pipeline: [
            { $match: req.campus.visible("reviewer", {}) },
            { $sort: { createdAt: -1, _id: -1 } },
            { $limit: 24 },
            { $project: { rating: 1, createdAt: 1 } },
          ],
          as: "reviews",
        },
      },
      { $unwind: "$reviews" },
      { $sort: { "reviews.createdAt": -1 } },
      { $limit: 24 },
      { $project: { title: 1, reviews: 1 } },
    ]),
  ]);
  const items = [
    ...sessions.map((s) => ({
      id: String(s._id),
      at: s.updatedAt,
      title: s.title,
      message: s.cancelled
        ? "Session cancelled"
        : s.createdBy.equals(id)
          ? s.participants.length + " participants joined"
          : s.attendance.some((a) => a.user.equals(id) && a.present)
            ? "Attendance confirmed · You can leave a review"
            : "Joined session updated",
    })),
    ...rides.map((r) => ({
      id: String(r._id),
      at: r.updatedAt,
      title: r.area,
      message:
        r.status === "Cancelled"
          ? "Ride cancelled"
          : r.creator.equals(id)
            ? r.requests.filter((q) => q.status === "pending").length +
              " pending ride requests"
            : "Ride request · " +
              r.requests.find((q) => q.user.equals(id))?.status,
    })),
    ...reviews.map((s) => ({
      id: String(s.reviews._id),
      at: s.reviews.createdAt,
      title: s.title,
      message: "New review · " + s.reviews.rating + " / 5",
    })),
  ]
    .filter((item) => item.at)
    .sort((a, b) => b.at - a.at)
    .slice(0, 24);
  res.json(
    items.map((item) => ({ ...item, unread: item.at > req.user.readThrough })),
  );
};
exports.read = async (req, res) => {
  const through = new Date(req.body.through);
  if (!Number.isFinite(+through) || through > Date.now())
    return res.status(400).json({ message: "Invalid time." });
  await User.updateOne(
    { _id: req.user._id },
    { $max: { readThrough: through } },
  );
  res.sendStatus(204);
};
