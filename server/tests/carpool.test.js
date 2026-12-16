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

const app = require("../app");

function makeAuthHeader(token) {
  return ["Bearer", token].join(" ");
}

describe("CampusArena carpool flow", () => {
  beforeAll(async () => {
    await database.start();
  });

  afterAll(async () => {
    await database.stop();
  });

  beforeEach(async () => {
    await database.clear();
  });

  it("creates a from-uni carpool and allows a request to join", async () => {
    const driver = await request(app).post("/api/auth/register").send({
      fullName: "Driver One",
      email: "driver1@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
      gender: "Female",
    });

    const rider = await request(app).post("/api/auth/register").send({
      fullName: "Rider One",
      email: "rider1@nu.edu.pk",
      password: "securepass123",
      confirmPassword: "securepass123",
      university: "FAST Islamabad",
      gender: "Female",
    });

    await request(app)
      .post("/api/auth/verify-email")
      .send({ token: driver.body.verificationToken });

    await request(app)
      .post("/api/auth/verify-email")
      .send({ token: rider.body.verificationToken });

    const driverLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "driver1@nu.edu.pk", password: "securepass123" });

    const riderLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "rider1@nu.edu.pk", password: "securepass123" });

    const createResponse = await request(app)
      .post("/api/carpools")
      .set("Authorization", `Bearer ${driverLogin.body.token}`)
      .send({
        journeyType: "From Uni",
        startingLocation: "Main Gate",
        destination: "G-11 Market",
        stops: ["Library", "Cafeteria"],
        journeyDate: new Date(Date.now() + 172800000)
          .toISOString()
          .slice(0, 10),
        departureTime: "18:30",
        transportType: "Car",
        seatsAvailable: 2,
        fareType: "Set Fare",
        fareAmount: 200,
        passengerPreference: "Girls Only",
        notes: "Pickup near gate 3.",
      });

    expect(createResponse.status).toBe(201);

    const requestResponse = await request(app)
      .post(`/api/carpools/${createResponse.body._id}/request`)
      .set("Authorization", `Bearer ${riderLogin.body.token}`);

    expect(requestResponse.status).toBe(200);

    const riderAuth = makeAuthHeader(riderLogin.body.token);
    expect((await request(app).get("/api/carpools")).status).toBe(401);
    const listResponse = await request(app)
      .get("/api/carpools?journeyType=From%20Uni")
      .set("Authorization", riderAuth);

    expect(listResponse.status).toBe(200);
    expect(listResponse.body.length).toBeGreaterThanOrEqual(1);
    expect(listResponse.body[0].approvedSeatCount).toBe(0);
    expect(listResponse.body[0]).not.toHaveProperty("requests");
    expect(listResponse.body[0]).not.toHaveProperty("creator");
    expect(listResponse.body[0]).not.toHaveProperty("startingLocation");
    expect(JSON.stringify(listResponse.body)).not.toMatch(/email|gender/i);

    const publicDetails = await request(app)
      .get(`/api/carpools/${createResponse.body._id}`)
      .set("Authorization", riderAuth);

    expect(publicDetails.status).toBe(200);
    expect(publicDetails.body.approvedSeatCount).toBe(0);
    expect(publicDetails.body).not.toHaveProperty("requests");
    expect(JSON.stringify(publicDetails.body)).not.toMatch(/email|gender/i);

    const unauthenticatedPrivateCarpools =
      await request(app).get("/api/carpools/my");
    expect(unauthenticatedPrivateCarpools.status).toBe(401);

    const riderPrivateCarpools = await request(app)
      .get("/api/carpools/my")
      .set("Authorization", makeAuthHeader(riderLogin.body.token));
    expect(riderPrivateCarpools.status).toBe(200);
    expect(riderPrivateCarpools.body).toEqual([]);

    const privateCarpools = await request(app)
      .get("/api/carpools/my")
      .set("Authorization", makeAuthHeader(driverLogin.body.token));

    expect(privateCarpools.status).toBe(200);
    expect(privateCarpools.body[0].requests[0].user.fullName).toBe("Rider One");
    expect(privateCarpools.body[0].requests[0].user).not.toHaveProperty(
      "email",
    );
    expect(privateCarpools.body[0].requests[0].user).not.toHaveProperty(
      "gender",
    );

    const ownerAuth = `Bearer ${driverLogin.body.token}`;
    const bookings = () =>
      request(app)
        .get("/api/carpools/bookings")
        .set("Authorization", riderAuth)
        .expect(200);
    expect((await bookings()).body[0].requestStatus).toBe("pending");
    const joinRequest = privateCarpools.body[0].requests[0];
    const rideUrl = `/api/carpools/${createResponse.body._id}`;
    const requestUrl = `${rideUrl}/requests/${joinRequest._id}`;
    const approval = await request(app)
      .patch(requestUrl)
      .set("Authorization", ownerAuth)
      .send({ status: "approved" });
    expect(approval.status).toBe(200);

    const approvedRide = await request(app)
      .get(rideUrl)
      .set("Authorization", riderAuth);
    expect(approvedRide.body.creator.fullName).toBe("Driver One");
    expect(approvedRide.status).toBe(200);
    expect(approvedRide.body.approvedSeatCount).toBe(1);

    await request(app)
      .patch(rideUrl)
      .set("Authorization", ownerAuth)
      .send({ transportType: "Bike" })
      .expect(409);
    await request(app)
      .delete(rideUrl + "/request")
      .set("Authorization", riderAuth)
      .expect(200);
    expect((await bookings()).body).toEqual([]);
    await request(app)
      .post(rideUrl + "/request")
      .set("Authorization", riderAuth)
      .expect(200);
    const cancelled = await request(app)
      .delete(rideUrl)
      .set("Authorization", ownerAuth);
    expect(cancelled.status).toBe(200);
    expect(
      (await request(app).get(rideUrl).set("Authorization", riderAuth)).status,
    ).toBe(404);

    expect((await bookings()).body[0].status).toBe("Cancelled");
    const decisionAfterCancel = await request(app)
      .patch(requestUrl)
      .set("Authorization", ownerAuth)
      .send({ status: "rejected" });
    expect(decisionAfterCancel.status).toBe(409);
  });
});
