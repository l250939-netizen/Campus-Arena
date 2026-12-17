// Account IDs are assigned by MongoDB. Registration and profile edits cannot grant roles.
exports.isAdmin = (user) =>
  Boolean(
    user.emailVerified &&
    !user.suspended &&
    (process.env.ADMIN_USER_IDS || "")
      .split(",")
      .some((id) => id.trim() === String(user._id)),
  );
