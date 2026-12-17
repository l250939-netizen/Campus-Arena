const mongoose = require("mongoose");
const { page } = require("../utils/page");

exports.authorize = async (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id))
    return res.status(400).json({ message: "Invalid session ID." });
  const session = await req.campus.Session.findOne({
    _id: id,
    cancelled: { $ne: true },
  });
  if (!session) return res.status(404).json({ message: "Session not found." });
  if (
    !session.createdBy.equals(req.user._id) &&
    !session.participants.some((p) => p.equals(req.user._id))
  )
    return res
      .status(403)
      .json({ message: "Reviews are private to the session." });
  req.sessionRecord = session;
  next();
};

exports.mine = async (req, res) => {
  const { sessionId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    return res.status(400).json({
      message: "Invalid session ID.",
    });
  }

  const review = await req.campus.Review.findOne({
    session: sessionId,
    reviewer: req.user._id,
  });

  return res.json({ review });
};

exports.list = async (req, res) => {
  const { sessionId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    return res.status(400).json({ message: "Invalid session ID." });
  }

  const reviews = await page(
    req.campus.Review.find({ session: sessionId })
      .select("rating comment createdAt reviewer")
      .sort({ createdAt: -1, _id: -1 }),
    req,
  );

  return res.json(
    reviews.map((review) => ({
      _id: review._id,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      mine: review.reviewer.equals(req.user._id),
    })),
  );
};

exports.create = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const rating = Number(req.body.rating);
    const comment =
      typeof req.body.comment === "string" ? req.body.comment.trim() : "";

    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID." });
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({
        message: "Rating must be a whole number from 1 to 5.",
      });
    }

    if (comment.length > 500) {
      return res.status(400).json({
        message: "Comment cannot exceed 500 characters.",
      });
    }

    const session = req.sessionRecord;

    if (!session) {
      return res.status(404).json({ message: "Session not found." });
    }

    if (session.createdBy.equals(req.user._id)) {
      return res.status(403).json({
        message: "You cannot review your own session.",
      });
    }

    const isParticipant = session.participants.some((participantId) =>
      participantId.equals(req.user._id),
    );

    if (!isParticipant) {
      return res.status(403).json({
        message: "Only participants who joined can review this session.",
      });
    }

    if (
      !session.attendance.some((e) => e.user.equals(req.user._id) && e.present)
    )
      return res
        .status(403)
        .json({ message: "Your host must confirm attendance first." });
    const endTime =
      new Date(session.startTime).getTime() +
      Number(session.durationMinutes) * 60 * 1000;

    if (Date.now() < endTime) {
      return res.status(400).json({
        message: "You can review this session after it ends.",
      });
    }

    const review = await req.campus.Review.create({
      session: session._id,
      reviewer: req.user._id,
      rating,
      comment,
    });

    await review.populate(req.campus.person("reviewer"));

    return res.status(201).json({
      message: "Review submitted successfully!",
      review,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "You have already reviewed this session.",
      });
    }

    throw error;
  }
};
