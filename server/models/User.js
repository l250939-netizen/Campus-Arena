const { defaultCampus, registrationCampuses } = require("../campuses");
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    bio: { type: String, default: "", maxlength: 200 },
    readThrough: { type: Date, default: () => new Date(0) },
    deletionUntil: Date,
    suspended: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    recoveryQueued: { type: Date, select: false },
    recoveryDue: { type: Date, select: false },
    resetHash: { type: String, select: false },
    resetUntil: { type: Date, select: false },
    resendLock: { type: Date, select: false },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    university: {
      type: String,
      enum: registrationCampuses,
      default: defaultCampus,
    },

    gender: {
      type: String,
      enum: ["Female", "Male", "Prefer not to say"],
      default: "Prefer not to say",
    },

    emailVerified: {
      type: Boolean,
      default: false,
    },

    verificationTokenHash: {
      type: String,
      default: null,
      select: false,
    },

    verificationTokenExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },

    // Rewards paused on main; restore this field with the feature/rewards branch.
    // meritPoints: {
    //   type: Number,
    //   default: 0,
    // },
  },
  { timestamps: true },
);

userSchema.index(
  { verificationTokenHash: 1 },
  { partialFilterExpression: { verificationTokenHash: { $type: "string" } } },
);
userSchema.index({ recoveryDue: 1 }, { sparse: true });
userSchema.index({ resetHash: 1 }, { sparse: true });
userSchema.index(
  { university: 1, suspended: 1 },
  { partialFilterExpression: { suspended: true } },
);
userSchema.index({ university: 1, _id: -1 });
module.exports = mongoose.model("User", userSchema);
