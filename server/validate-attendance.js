const database = require("./tests/database");
process.env.SMTP_HOST = "";
const request = require("supertest");
const mongoose = require("mongoose");
const app = require("./app");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

(async () => {
  try {
    await database.start();
    const host = await request(app).post("/api/auth/register").send({
      fullName: "Host User",
      email: "host@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
    });

    const attendee = await request(app).post("/api/auth/register").send({
      fullName: "Attendee User",
      email: "attendee@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
    });

    await request(app)
      .post("/api/auth/verify-email")
      .send({ token: host.body.verificationToken });

    await request(app)
      .post("/api/auth/verify-email")
      .send({ token: attendee.body.verificationToken });

    const hostLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "host@nu.edu.pk", password: "securepass123" });

    const attendeeLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "attendee@nu.edu.pk", password: "securepass123" });

    const sessionResponse = await request(app)
      .post("/api/sessions")
      .set("Authorization", `Bearer ${hostLogin.body.token}`)
      .send({
        title: "Attendance Session",
        category: "Study Session",
        audience: "All",
        location: "Library",
        startTime: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        durationMinutes: 30,
        maxParticipants: 10,
        studyDetails: {
          topic: "Algorithms",
          department: "CS",
          batch: "2024",
        },
      });

    const sessionId = sessionResponse.body._id;

    const joinResponse = await request(app)
      .post(`/api/sessions/${sessionId}/join`)
      .set("Authorization", `Bearer ${attendeeLogin.body.token}`);

    if (joinResponse.status !== 200) {
      throw new Error(`Join failed: ${JSON.stringify(joinResponse.body)}`);
    }

    await mongoose
      .model("Session")
      .updateOne(
        { _id: sessionId },
        { $set: { startTime: new Date(Date.now() - 7200000) } },
      );
    const attendanceResponse = await request(app)
      .post(`/api/sessions/${sessionId}/attendance`)
      .set("Authorization", `Bearer ${hostLogin.body.token}`)
      .send({
        participantId: attendee.body.user.id,
        attended: true,
      });

    if (attendanceResponse.status !== 200) {
      throw new Error(
        `Attendance failed: ${JSON.stringify(attendanceResponse.body)}`,
      );
    }

    console.log("ATTENDANCE_OK");
    await database.stop();
    process.exit(0);
  } catch (error) {
    console.error("ATTENDANCE_FAIL", error.message);
    await database.stop().catch(() => {});
    process.exit(1);
  }
})();
