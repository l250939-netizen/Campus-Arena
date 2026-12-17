const { defaultCampus } = require("../campuses");
const Session = require("../models/Session");
const Carpool = require("../models/Carpool");
const Review = require("../models/Review");
const User = require("../models/User");

// Only the original campus owns untagged records during the migration.
module.exports = async function campus(req, res, next) {
  const university = req.user.university;
  if (typeof university !== "string" || !university.trim())
    return res.status(403).json({ message: "Campus unavailable." });
  const match =
    university === defaultCampus
      ? { $or: [{ university }, { university: { $exists: false } }] }
      : { university };
  const scope = (filter) => ({ $and: [match, filter] });
  const id = req.user._id;
  const [edges, suspended] = await Promise.all([
    require("../models/Safety")
      .Block.find({ university, $or: [{ actor: id }, { subject: id }] })
      .select("actor subject")
      .lean(),
    User.find({ university, suspended: true }).select("_id").lean(),
  ]);
  const hidden = [
    ...edges.map((b) => (b.actor.equals(id) ? b.subject : b.actor)),
    ...suspended.map((u) => u._id),
  ];
  const visible = (field, filter) =>
    hidden.length
      ? scope({ $and: [filter, { [field]: { $nin: hidden } }] })
      : scope(filter);
  function repository(model, field) {
    const select = (filter) => visible(field, filter);
    return {
      find: (filter = {}) => model.find(select(filter)),
      findOne: (filter) => model.findOne(select(filter)),
      findById: (_id) => model.findOne(select({ _id })),
      findOneAndUpdate: (filter, update, options) =>
        model.findOneAndUpdate(select(filter), update, options),
      create: (fields) => model.create({ ...fields, university }),
    };
  }
  req.campus = {
    scope,
    visible,
    Session: repository(Session, "createdBy"),
    Carpool: repository(Carpool, "creator"),
    Review: repository(Review, "reviewer"),
    findRider: (_id) => User.findOne(visible("_id", { _id })),
    person: (path) => ({ path, select: "fullName", match: visible("_id", {}) }),
  };
  next();
};
