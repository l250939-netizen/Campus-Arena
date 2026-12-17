const { defaultCampus } = require("../campuses");
const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema(
  {
    university: {
      type: String,
      required: true,
      immutable: true,
      default: defaultCampus,
    },
    cancelled: { type: Boolean, default: false },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },

    category: {
      type: String,
      required: true,
      enum: [
        "Futsal",
        "Cricket",
        "Basketball",
        "Tennis",
        "Table Tennis",
        "Badminton",
        "Volleyball",
        "Cards",
        "FIFA",
        "Tekken",
        "Study Session",
      ],
    },

    audience: {
      type: String,
      enum: ["All", "Girls only"],
      default: "All",
    },

    location: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },

    startTime: {
      type: Date,
      required: true,
    },

    durationMinutes: {
      type: Number,
      required: true,
      min: 15,
      max: 1440,
      validate: Number.isInteger,
    },

    maxParticipants: {
      type: Number,
      required: true,
      min: 2,
      max: 500,
      validate: Number.isInteger,
    },

    attendance: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
        present: {
          type: Boolean,
          default: false,
        },
        markedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    studyDetails: {
      topic: { type: String, trim: true, maxlength: 160 },
      department: { type: String, trim: true, maxlength: 160 },
      batch: { type: String, trim: true, maxlength: 160 },
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    participants: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },

  {
    timestamps: true,
    optimisticConcurrency: true,
  },
);

sessionSchema.index({ university: 1, startTime: -1, _id: -1 });
sessionSchema.index({ university: 1, participants: 1, startTime: -1, _id: -1 });
sessionSchema.index({ university: 1, createdBy: 1, startTime: -1, _id: -1 });
sessionSchema.index({ university: 1, createdBy: 1, updatedAt: -1, _id: -1 });
sessionSchema.index({ university: 1, participants: 1, updatedAt: -1, _id: -1 });
module.exports = mongoose.model("Session", sessionSchema);
