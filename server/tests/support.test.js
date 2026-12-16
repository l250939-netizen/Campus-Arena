const database = require("./database");
const {
  describe,
  it,
  before: beforeAll,
  after: afterAll,
  beforeEach,
} = require("node:test");
const { expect } = require("expect");
const jest = require("jest-mock");
require("nodemailer").createTransport = jest.fn();

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "support-test-secret";
process.env.APP_URL = "http://localhost:5173";
process.env.SMTP_HOST = "smtp.test.invalid";
process.env.SMTP_PORT = "587";
process.env.SMTP_USER = "campusarena@example.test";
process.env.SMTP_PASS = "test-password";
process.env.SMTP_FROM = "CampusArena <campusarena@example.test>";
process.env.SUPPORT_EMAIL = "support@example.org";

const request = require("supertest");
const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const BugReport = require("../models/BugReport");
const app = require("../app");

const transporter = {
  sendMail: jest.fn(),
};

nodemailer.createTransport.mockReturnValue(transporter);

beforeAll(async () => {
  await database.start();
});

afterAll(async () => {
  await database.stop();
});

beforeEach(async () => {
  await database.clear();
  transporter.sendMail
    .mockReset()
    .mockResolvedValue({ messageId: "test-message" });
});

describe("CampusArena support", () => {
  it("validates bug report submissions", async () => {
    const response = await request(app).post("/api/support/bug-report").send({
      email: "not-an-email",
      category: "Other",
      description: "short",
    });

    expect(response.status).toBe(400);
  });

  it("stores a bug report and emails it to the support address", async () => {
    const response = await request(app).post("/api/support/bug-report").send({
      name: "Campus Student",
      email: "student@example.com",
      category: "Session",
      description: "The session card does not display my latest edit.",
      pageUrl: "http://localhost:5173/help?token=private#secret",
    });

    expect(response.status).toBe(201);
    expect(response.body.reportId).toBeTruthy();
    expect(await BugReport.countDocuments()).toBe(1);
    expect((await BugReport.findOne()).pageUrl).toBe("/help");
    expect(transporter.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "support@example.org",
        replyTo: "student@example.com",
        subject: "[CampusArena Bug Report] Session",
      }),
    );
  });
});

it("queues failed deliveries and leases a single retry across workers", async () => {
  transporter.sendMail.mockRejectedValueOnce(Error("offline"));
  await request(app)
    .post("/api/support/bug-report")
    .send({
      category: "Display",
      email: "external@example.org",
      description: "The heading overlaps.",
    })
    .expect(201);
  const report = await BugReport.findOne();
  expect(report.delivered).toBe(false);
  await BugReport.updateOne(
    { _id: report._id },
    { $set: { retryAt: new Date(0) } },
  );
  const { retryReports } = require("../utils/reportDelivery");
  await Promise.all([retryReports(), retryReports()]);
  expect(transporter.sendMail).toHaveBeenCalledTimes(2);
  expect((await BugReport.findOne()).delivered).toBe(true);
});
