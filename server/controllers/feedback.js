const Feedback = require("../models/Feedback");
const { page } = require("../utils/page");
exports.create = async (req, res) => {
  const { rating, comment } = req.body;
  if (
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5 ||
    typeof comment !== "string" ||
    !comment.trim() ||
    comment.length > 1000
  )
    return res
      .status(400)
      .json({ message: "Choose a rating and enter up to 1,000 characters." });
  await Feedback.create({
    rating,
    comment: comment.trim(),
    university: req.user.university,
    author: req.user._id,
  });
  res.status(201).json({ message: "Thank you. Your feedback was saved." });
};
exports.list = async (req, res) => {
  res.json(
    await page(
      Feedback.find({ university: req.user.university })
        .select("rating comment createdAt")
        .sort({ createdAt: -1, _id: -1 })
        .lean(),
      req,
    ),
  );
};
