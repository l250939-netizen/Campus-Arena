const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  university: { type: String, required: true },
  author: { type: mongoose.Schema.Types.ObjectId, required: true },
  rating: {
    type: Number,
    min: 1,
    max: 5,
    required: true,
    validate: Number.isInteger,
  },
  comment: { type: String, required: true, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now },
});
schema.index({ university: 1, createdAt: -1, _id: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });
module.exports = mongoose.model("Feedback", schema);
