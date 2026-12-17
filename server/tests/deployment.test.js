const { before, after, it } = require("node:test");
const assert = require("node:assert/strict");
const database = require("./database");
const mongoose = require("mongoose");
const request = require("supertest");
const app = require("../app");
const { checkIndexes } = require("../server");
const { migrateConnected } = require("../migrate");
before(database.start);
after(database.stop);

it("migrates legacy carpool dates and production indexes twice safely", async () => {
  const rides = mongoose.model("Carpool");
  const { insertedId } = await rides.collection.insertOne({
    journeyDate: new Date("2030-01-01"),
    departureTime: "01:15",
    requests: [],
    transportType: "Bike",
  });
  await migrateConnected();
  await migrateConnected();
  const ride = await rides.findById(insertedId);
  assert.equal(ride.departureAt.toISOString(), "2029-12-31T20:15:00.000Z");
  assert.equal(ride.seatsAvailable, 1);
  assert.equal(
    (await rides.collection.findOne({ _id: insertedId })).university,
    "FAST Islamabad",
  );
  assert.equal(
    await mongoose.connection.collection("schema_migrations").countDocuments(),
    2,
  );
  await checkIndexes();
  await request(app).get("/api").expect(200);
  app.locals.draining = true;
  await request(app).get("/api").expect(503);
  app.locals.draining = false;
});

it("rejects malformed requests and throttles repeated login attempts", async () => {
  await request(app)
    .post("/api/auth/login")
    .type("json")
    .send("{")
    .expect("Content-Type", /json/)
    .expect(400);
  const login = () =>
    request(app)
      .post("/api/auth/login")
      .send({ email: "missing@example.org", password: "not-a-password" });
  for (let i = 0; i < 10; i++) await login().expect(401);
  await login().expect(429);
});

it("bounds feeds and withholds roster and location from an unrelated viewer", async () => {
  const User = mongoose.model("User"),
    Session = mongoose.model("Session");
  const user = await User.create({
    fullName: "Viewer",
    email: "viewer@example.org",
    emailVerified: true,
    passwordHash: "unused",
  });
  const host = new mongoose.Types.ObjectId();
  process.env.JWT_SECRET = "local-test-only";
  const token = require("jsonwebtoken").sign(
    { userId: user.id },
    process.env.JWT_SECRET,
    { expiresIn: "1h" },
  );
  await Session.insertMany(
    Array.from({ length: 30 }, (_, i) => ({
      title: "Group " + i,
      createdBy: host,
      location: "Private",
      category: "Tennis",
      durationMinutes: 60,
      startTime: new Date(Date.now() + 60000),
      maxParticipants: 4,
      participants: [new mongoose.Types.ObjectId()],
    })),
  );
  const get = (offset) =>
    request(app)
      .get("/api/sessions?offset=" + offset)
      .set("Authorization", "Bearer " + token)
      .expect(200);
  const first = (await get(0)).body,
    second = (await get(24)).body;
  assert.equal(first.length, 24);
  assert.equal(second.length, 6);
  assert.equal(new Set([...first, ...second].map((e) => e._id)).size, 30);
  assert.equal(first[0].participantCount, 2);
  for (const key of ["participants", "attendance", "location", "createdBy"])
    assert.equal(key in first[0], false);
});
