const BugReport = require("../models/BugReport");
const { deliverReport } = require("../utils/reportDelivery");

const emailPattern =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

exports.report = async (req, res) => {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const category = req.body.category;
  const description =
    typeof req.body.description === "string" ? req.body.description.trim() : "";
  const pageUrl =
    typeof req.body.pageUrl === "string"
      ? req.body.pageUrl
          .split(/[?#]/)[0]
          .replace(/^https?:\/\/[^/]+/i, "")
          .slice(0, 500)
      : "";

  if (email.length > 254 || name.length > 100 || !emailPattern.test(email)) {
    return res
      .status(400)
      .json({ message: "Please provide a valid email address." });
  }

  if (
    !["Account", "Session", "Carpool", "Display", "Other"].includes(category)
  ) {
    return res
      .status(400)
      .json({ message: "Please choose a valid bug category." });
  }

  if (description.length < 10 || description.length > 3000) {
    return res
      .status(400)
      .json({ message: "Describe the bug in 10 to 3000 characters." });
  }

  const report = await BugReport.create({
    name,
    email,
    category,
    description,
    pageUrl,
  });

  await deliverReport(report._id);

  return res.status(201).json({
    message: "Bug report submitted. Thank you for helping improve CampusArena.",
    reportId: report._id,
  });
};
