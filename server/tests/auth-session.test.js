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
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret";
process.env.SMTP_HOST = "";
process.env.SMTP_USER = "";
process.env.SMTP_PASS = "";

const request = require("supertest");
const mongoose = require("mongoose");
const Session = require("../models/Session");

const app = require("../app");

function makeAuthHeader(token) {
  return ["Bearer", token].join(" ");
}

describe("CampusArena auth and session flow", () => {
  beforeAll(async () => {
    await database.start();
  });

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.clear();
  });

  it("registers a student with a FAST university email", async () => {
    const response = await request(app).post("/api/auth/register").send({
      fullName: "Ali Khan",
      email: "ali@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
    });

    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe("ali@nu.edu.pk");
    expect(response.body.user.emailVerified).toBe(false);

    const verificationResponse = await request(app)
      .post("/api/auth/verify-email")
      .send({ token: response.body.verificationToken });

    expect(verificationResponse.status).toBe(200);
    expect(verificationResponse.body.user.emailVerified).toBe(true);
  });

  it("logs in and creates a session for an authenticated user", async () => {
    const registerResponse = await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Maria Noor",
        email: "maria@nu.edu.pk",
        password: "securepass123",
        confirmPassword: "securepass123",
        university: "FAST Islamabad",
      });

    expect(registerResponse.status).toBe(201);

    const verifyResponse = await request(app)
      .post("/api/auth/verify-email")
      .send({ token: registerResponse.body.verificationToken });

    expect(verifyResponse.status).toBe(200);

    const loginResponse = await request(app).post("/api/auth/login").send({
      email: "maria@nu.edu.pk",
      password: "securepass123",
    });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.token).toBeTruthy();

    const sessionResponse = await request(app)
      .post("/api/sessions")
      .set("Authorization", `Bearer ${loginResponse.body.token}`)
      .send({
        title: "Evening Futsal",
        category: "Futsal",
        audience: "All",
        location: "Sports Ground",
        startTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        durationMinutes: 60,
        maxParticipants: 10,
        participants: [new mongoose.Types.ObjectId().toString()],
        attendance: [
          {
            user: new mongoose.Types.ObjectId().toString(),
            present: true,
          },
        ],
      });

    expect(sessionResponse.status).toBe(201);
    expect(sessionResponse.body.title).toBe("Evening Futsal");
    expect(sessionResponse.body.createdBy).toBeTruthy();
    expect(sessionResponse.body.participants).toEqual([]);
    expect(sessionResponse.body.attendance).toEqual([]);
  });

  it("enforces girls-only sessions and atomically enforces session capacity", async () => {
    async function registerAndLogin({ fullName, email, gender }) {
      const registration = await request(app).post("/api/auth/register").send({
        fullName,
        email,
        password: "securepass123",
        confirmPassword: "securepass123",
        university: "FAST Islamabad",
        gender,
      });

      expect(registration.status).toBe(201);

      const verification = await request(app)
        .post("/api/auth/verify-email")
        .send({ token: registration.body.verificationToken });
      expect(verification.status).toBe(200);

      const login = await request(app)
        .post("/api/auth/login")
        .send({ email, password: "securepass123" });
      expect(login.status).toBe(200);

      return { user: registration.body.user, token: login.body.token };
    }

    const host = await registerAndLogin({
      fullName: "Session Host",
      email: "sessionhost@nu.edu.pk",
      gender: "Male",
    });
    const femaleParticipant = await registerAndLogin({
      fullName: "Female Participant",
      email: "female@nu.edu.pk",
      gender: "Female",
    });
    const maleParticipant = await registerAndLogin({
      fullName: "Male Participant",
      email: "male@nu.edu.pk",
      gender: "Male",
    });

    const girlsOnlySession = await request(app)
      .post("/api/sessions")
      .set("Authorization", makeAuthHeader(host.token))
      .send({
        title: "Girls-only Study Group",
        studyDetails: { topic: "Math", department: "CS", batch: "2026" },
        category: "Study Session",
        audience: "Girls only",
        location: "Library",
        startTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        durationMinutes: 60,
        maxParticipants: 4,
      });

    expect(girlsOnlySession.status).toBe(201);
    const rejectedJoin = await request(app)
      .post(`/api/sessions/${girlsOnlySession.body._id}/join`)
      .set("Authorization", makeAuthHeader(maleParticipant.token));
    expect(rejectedJoin.status).toBe(403);

    const acceptedGirlsOnlyJoin = await request(app)
      .post(`/api/sessions/${girlsOnlySession.body._id}/join`)
      .set("Authorization", makeAuthHeader(femaleParticipant.token));
    expect(acceptedGirlsOnlyJoin.status).toBe(200);

    const capacityLimitedSession = await request(app)
      .post("/api/sessions")
      .set("Authorization", makeAuthHeader(host.token))
      .send({
        title: "Limited Capacity Session",
        category: "Futsal",
        audience: "All",
        location: "Sports Ground",
        startTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        durationMinutes: 60,
        maxParticipants: 2,
      });

    const joinResults = await Promise.all([
      request(app)
        .post(`/api/sessions/${capacityLimitedSession.body._id}/join`)
        .set("Authorization", makeAuthHeader(femaleParticipant.token)),
      request(app)
        .post(`/api/sessions/${capacityLimitedSession.body._id}/join`)
        .set("Authorization", makeAuthHeader(maleParticipant.token)),
    ]);

    expect(joinResults.map((result) => result.status).sort()).toEqual([
      200, 400,
    ]);

    const savedCapacitySession = await mongoose
      .model("Session")
      .findById(capacityLimitedSession.body._id);
    expect(savedCapacitySession.participants).toHaveLength(1);
  });

  it("returns the authenticated profile without exposing disabled reward scores", async () => {
    const first = await request(app).post("/api/auth/register").send({
      fullName: "Ayesha Ali",
      email: "ayesha@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
    });

    const second = await request(app).post("/api/auth/register").send({
      fullName: "Bilal Shah",
      email: "bilal@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
    });

    await request(app)
      .post("/api/auth/verify-email")
      .send({ token: first.body.verificationToken });

    await request(app)
      .post("/api/auth/verify-email")
      .send({ token: second.body.verificationToken });

    const loginResponse = await request(app).post("/api/auth/login").send({
      email: "ayesha@nu.edu.pk",
      password: "securepass123",
    });

    const profileResponse = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${loginResponse.body.token}`);

    const leaderboardResponse = await request(app)
      .get("/api/auth/leaderboard")
      .set("Authorization", `Bearer ${loginResponse.body.token}`);

    expect(profileResponse.status).toBe(200);
    expect(profileResponse.body.user).not.toHaveProperty("meritPoints");
    expect(leaderboardResponse.status).toBe(404);
  });

  it("keeps reward claims unavailable on the main application", async () => {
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

    const hostLogin = await request(app).post("/api/auth/login").send({
      email: "host@nu.edu.pk",
      password: "securepass123",
    });

    const attendeeLogin = await request(app).post("/api/auth/login").send({
      email: "attendee@nu.edu.pk",
      password: "securepass123",
    });

    const sessionResponse = await request(app)
      .post("/api/sessions")
      .set("Authorization", `Bearer ${hostLogin.body.token}`)
      .send({
        title: "Completed Study Sprint",
        category: "Study Session",
        audience: "All",
        location: "Library",
        startTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        durationMinutes: 60,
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

    expect(joinResponse.status).toBe(200);

    await Session.findByIdAndUpdate(sessionId, {
      $set: {
        startTime: new Date(Date.now() - 2 * 60 * 60 * 1000),
        durationMinutes: 30,
      },
    });

    const attendanceResponse = await request(app)
      .post(`/api/sessions/${sessionId}/attendance`)
      .set("Authorization", `Bearer ${hostLogin.body.token}`)
      .send({
        participantId: attendee.body.user.id,
        attended: true,
      });

    expect(attendanceResponse.status).toBe(200);
    expect(attendanceResponse.body.attendance).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ user: attendee.body.user.id, present: true }),
      ]),
    );

    const viewer = makeAuthHeader(attendeeLogin.body.token);
    await request(app).get("/api/sessions").expect(401);
    await request(app)
      .get("/api/reviews/session/" + sessionId)
      .expect(401);
    const feed = await request(app)
      .get("/api/sessions")
      .set("Authorization", viewer)
      .expect(200);
    expect(feed.body[0].joined).toBe(true);
    expect(feed.body[0]).not.toHaveProperty("attendance");
    expect(feed.body[0]).not.toHaveProperty("participants");
    await request(app)
      .delete("/api/sessions/" + sessionId)
      .set("Authorization", makeAuthHeader(hostLogin.body.token))
      .expect(409);
    const review = () =>
      request(app)
        .post("/api/reviews/session/" + sessionId)
        .set("Authorization", viewer)
        .send({ rating: 5 });
    await review().expect(201);
    await review().expect(409);
    const ratings = await request(app)
      .get("/api/reviews/session/" + sessionId)
      .set("Authorization", viewer)
      .expect(200);
    expect(ratings.body[0]).not.toHaveProperty("reviewer");
    const rewardClaimResponse = await request(app)
      .post(`/api/rewards/session/${sessionId}/claim`)
      .set("Authorization", `Bearer ${hostLogin.body.token}`);

    expect(rewardClaimResponse.status).toBe(404);

    const attendeeProfile = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${attendeeLogin.body.token}`);

    expect(attendeeProfile.body.user).not.toHaveProperty("meritPoints");
  });
});
