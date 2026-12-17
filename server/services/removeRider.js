const Carpool = require("../models/Carpool");
module.exports = async function removeRider(filter, id) {
  await Carpool.updateMany(
    filter,
    [
      {
        $set: {
          requests: {
            $filter: {
              input: "$requests",
              as: "r",
              cond: { $ne: ["$$r.user", id] },
            },
          },
          __v: { $add: [{ $ifNull: ["$__v", 0] }, 1] },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              {
                $and: [
                  { $eq: ["$status", "Full"] },
                  {
                    $lt: [
                      {
                        $size: {
                          $filter: {
                            input: "$requests",
                            as: "r",
                            cond: { $eq: ["$$r.status", "approved"] },
                          },
                        },
                      },
                      "$seatsAvailable",
                    ],
                  },
                ],
              },
              "Open",
              "$status",
            ],
          },
        },
      },
    ],
    { updatePipeline: true },
  );
};
