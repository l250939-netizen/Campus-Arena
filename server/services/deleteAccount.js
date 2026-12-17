const User = require("../models/User");
const Session = require("../models/Session");
const Carpool = require("../models/Carpool");
const Review = require("../models/Review");
const BugReport = require("../models/BugReport");

// Repeatable on standalone MongoDB. Remove the login last.
module.exports = async function deleteAccount(user, { scope }) {
  const id = user._id;
  const deletionUntil = new Date(Date.now() + 600000);
  const lock = await User.updateOne(
    {
      _id: id,
      passwordHash: user.passwordHash,
      tokenVersion: user.tokenVersion,
      $or: [{ deletionUntil: null }, { deletionUntil: { $lte: new Date() } }],
    },
    { $set: { deletionUntil } },
  );
  if (!lock.matchedCount) throw Error("Account changed");
  try {
    for await (const session of Session.find(scope({ createdBy: id }))
      .select("_id")
      .cursor()) {
      await Review.deleteMany(scope({ session: session._id }));
    }
    await Review.deleteMany(scope({ reviewer: id }));
    await Session.deleteMany(scope({ createdBy: id }));
    await Session.updateMany(scope({ participants: id }), {
      $pull: { participants: id, attendance: { user: id } },
      $inc: { __v: 1 },
    });
    await Carpool.deleteMany(scope({ creator: id }));
    await require("./removeRider")(scope({ "requests.user": id }), id);
    await require("../models/Safety").Block.deleteMany(
      scope({ $or: [{ actor: id }, { subject: id }] }),
    );
    await require("../models/Feedback").deleteMany(scope({ author: id }));
    await BugReport.deleteMany({ email: user.email });
    if (!(await User.deleteOne({ _id: id, deletionUntil })).deletedCount)
      throw Error("Deletion lease expired");
  } catch (error) {
    await User.updateOne(
      { _id: id, deletionUntil },
      { $unset: { deletionUntil: 1 } },
    );
    throw error;
  }
};
