const { defaultCampus } = require("../campuses");
const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
  {
    university: {
      type: String,
      required: true,
      immutable: true,
      default: defaultCampus,
    },
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Session",
      required: true,
    },

    reviewer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: Number.isInteger,
        message: "Rating must be a whole number from 1 to 5.",
      },
    },

    comment: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
  },
  {
    timestamps: true,
  },
);

// A participant can review a session only once.
reviewSchema.index({ session: 1, reviewer: 1 }, { unique: true });

reviewSchema.index({ university: 1, session: 1, createdAt: -1, _id: -1 });
module.exports = mongoose.model("Review", reviewSchema);
