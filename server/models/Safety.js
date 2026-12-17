const mongoose = require("mongoose");
const id = { type: mongoose.Schema.Types.ObjectId, required: true };
const base = {
  university: { type: String, required: true },
  actor: id,
  subject: id,
};
const block = new mongoose.Schema(
  { ...base, label: { type: String, maxlength: 120 } },
  { timestamps: true },
);
block.index({ university: 1, actor: 1, subject: 1 }, { unique: true });
block.index({ university: 1, subject: 1 });
const report = new mongoose.Schema(
  {
    ...base,
    kind: { type: String, required: true },
    resource: id,
    category: String,
    details: { type: String, maxlength: 800 },
    snapshot: { type: String, maxlength: 600 },
    status: {
      type: String,
      enum: ["Open", "Resolved", "Dismissed"],
      default: "Open",
    },
    closedAt: Date,
  },
  { timestamps: true, optimisticConcurrency: true },
);
report.index({ university: 1, status: 1, createdAt: -1 });
report.index({ closedAt: 1 }, { expireAfterSeconds: 90 * 86400 });
const audit = new mongoose.Schema({
  ...base,
  action: String,
  resource: mongoose.Schema.Types.ObjectId,
  reason: { type: String, maxlength: 200 },
  outcome: { type: String, default: "Pending" },
  createdAt: { type: Date, default: Date.now },
});
audit.index({ university: 1, createdAt: -1 });
audit.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });
module.exports = {
  Block: mongoose.model("Block", block),
  Report: mongoose.model("SafetyReport", report),
  Audit: mongoose.model("Audit", audit),
};
