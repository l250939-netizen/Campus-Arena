const { defaultCampus } = require("../campuses");
const mongoose = require("mongoose");

const carpoolSchema = new mongoose.Schema(
  {
    university: {
      type: String,
      required: true,
      immutable: true,
      default: defaultCampus,
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    area: { type: String, maxlength: 60 },
    journeyType: {
      type: String,
      enum: ["From Uni", "To Uni"],
      required: true,
    },
    startingLocation: {
      type: String,
      required: true,
      trim: true,
    },
    destination: {
      type: String,
      required: true,
      trim: true,
    },
    stops: [
      {
        type: String,
        trim: true,
      },
    ],
    departureAt: { type: Date, required: true },
    journeyDate: {
      type: Date,
      required: true,
    },
    departureTime: {
      type: String,
      required: true,
    },
    transportType: {
      type: String,
      enum: ["Bike", "Car", "Split InDrive"],
      required: true,
    },
    seatsAvailable: {
      type: Number,
      default: 0,
      min: 0,
    },
    fareType: {
      type: String,
      enum: ["Set Fare", "Decide in Person"],
      required: true,
    },
    fareAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
    passengerPreference: {
      type: String,
      enum: ["Girls Only", "Anyone"],
      default: "Anyone",
    },
    status: {
      type: String,
      enum: ["Open", "Full", "Cancelled"],
      default: "Open",
    },
    requests: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        status: {
          type: String,
          enum: ["pending", "approved", "rejected"],
          default: "pending",
        },
        requestedAt: {
          type: Date,
          default: Date.now,
        },
        notes: {
          type: String,
          default: "",
          trim: true,
        },
      },
    ],
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  },
);

carpoolSchema.index({ university: 1, journeyType: 1, departureAt: 1, _id: 1 });
carpoolSchema.index({ university: 1, creator: 1, createdAt: -1, _id: -1 });
carpoolSchema.index({
  university: 1,
  "requests.user": 1,
  updatedAt: -1,
  _id: -1,
});
carpoolSchema.index({ university: 1, creator: 1, updatedAt: -1, _id: -1 });
module.exports = mongoose.model("Carpool", carpoolSchema);
