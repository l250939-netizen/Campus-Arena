const mongoose = require("mongoose");

const bugReportSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    category: {
      type: String,
      required: true,
      enum: ["Account", "Session", "Carpool", "Display", "Other"],
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 3000,
    },
    pageUrl: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    attempts: { type: Number, default: 0 },
    retryAt: { type: Date, default: Date.now },
    delivered: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["Open", "Investigating", "Resolved"],
      default: "Open",
    },
  },
  { timestamps: true },
);

bugReportSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });
bugReportSchema.index({ delivered: 1, status: 1, retryAt: 1 });
module.exports = mongoose.model("BugReport", bugReportSchema);
