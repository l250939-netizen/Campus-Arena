const Session = require("../models/Session");
const Review = require("../models/Review");
// Group attendance-verified reviews by host without exposing reviewer identities.
module.exports = async function reputation(campus, ids) {
  if (!ids.length) return new Map();
  const rows = await Session.aggregate([
    {
      $match: campus.scope({
        createdBy: { $in: ids },
        cancelled: { $ne: true },
      }),
    },
    {
      $lookup: {
        from: Review.collection.name,
        localField: "_id",
        foreignField: "session",
        pipeline: [
          { $match: campus.visible("reviewer", {}) },
          {
            $group: {
              _id: null,
              total: { $sum: "$rating" },
              count: { $sum: 1 },
            },
          },
        ],
        as: "ratings",
      },
    },
    { $unwind: "$ratings" },
    {
      $group: {
        _id: "$createdBy",
        total: { $sum: "$ratings.total" },
        count: { $sum: "$ratings.count" },
      },
    },
  ]);
  return new Map(
    rows.map((row) => [
      String(row._id),
      { average: row.total / row.count, count: row.count },
    ]),
  );
};
