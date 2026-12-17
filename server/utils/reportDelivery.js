const BugReport = require("../models/BugReport");
const { sendEmail, isEmailConfigured } = require("../services/email");

// Lease attempts so separate replicas cannot send the same queued report concurrently.
async function deliverReport(id) {
  if (!isEmailConfigured() || !process.env.SUPPORT_EMAIL) return;
  const report = await BugReport.findOneAndUpdate(
    {
      _id: id,
      delivered: false,
      status: "Open",
      attempts: { $lt: 4 },
      retryAt: { $lte: new Date() },
    },
    { $inc: { attempts: 1 }, $set: { retryAt: new Date(Date.now() + 600000) } },
    { returnDocument: "after" },
  );
  if (!report) return;
  const { email, name, category, pageUrl, description } = report;
  const recipient = process.env.SUPPORT_EMAIL;
  try {
    await sendEmail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: recipient,
      replyTo: email,
      subject: `[CampusArena Bug Report] ${category}`,
      text: [
        `Category: ${category}`,
        `Name: ${name || "Not provided"}`,
        `Email: ${email}`,
        `Page: ${pageUrl || "Not provided"}`,
        "",
        description,
      ].join("\n"),
    });
    await BugReport.updateOne(
      { _id: report._id },
      { $set: { delivered: true } },
    );
  } catch (emailError) {
    console.error("Bug report email could not be sent:", emailError.message);
  }
}
async function retryReports() {
  const reports = await BugReport.find({
    delivered: false,
    status: "Open",
    attempts: { $lt: 4 },
    retryAt: { $lte: new Date() },
  })
    .sort({ retryAt: 1 })
    .select("_id")
    .lean()
    .limit(10);
  for (const report of reports) await deliverReport(report._id);
}
module.exports = { deliverReport, retryReports };
