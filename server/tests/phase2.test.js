const { before, after, it } = require("node:test");
const assert = require("node:assert/strict");
const database = require("./database");
const mongoose = require("mongoose");
const request = require("supertest");
process.env.JWT_SECRET = require("node:crypto").randomUUID();
process.env.SMTP_HOST = "";
const app = require("../app");
before(database.start);
after(database.stop);

it("restores opted-in logins, scopes activity, edits profiles and deletes only with reauthentication", async () => {
  const email = "tester@example.org",
    password = "Testing12345",
    university = "FAST Islamabad";
  const api = request(app);
  const registration = await api
    .post("/api/auth/register")
    .send({
      fullName: "External Tester",
      email,
      password,
      confirmPassword: password,
      university,
    })
    .expect(201);
  await api
    .post("/api/auth/verify-email")
    .send({ token: registration.body.verificationToken })
    .expect(200);
  const login = await api
    .post("/api/auth/login")
    .send({ email, password, remember: true })
    .expect(200);
  const auth = { Authorization: "Bearer " + login.body.token };

  const cookie = login.headers["set-cookie"][0];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const id = login.body.user.id;
  const restore = () =>
    api
      .post("/api/auth/restore")
      .set("Cookie", cookie.split(";")[0])
      .send({ id });
  await restore().expect(200);
  await api.post("/api/auth/restore").send({ id }).expect(401);
  await api
    .patch("/api/account")
    .set(auth)
    .send({
      fullName: "Updated",
      bio: "Tennis",
      email: "new@example.org",
      university: "other",
    })
    .expect(200);
  const profile = await api.get("/api/account").set(auth).expect(200);
  assert.equal(profile.body.user.bio, "Tennis");
  assert.equal(profile.body.user.email, email);
  const user = new mongoose.Types.ObjectId(id),
    other = new mongoose.Types.ObjectId();
  const Session = mongoose.model("Session"),
    Ride = mongoose.model("Carpool");
  const base = {
    title: "Tennis [A]",
    category: "Tennis",
    audience: "All",
    university,
    location: "Court",
    createdBy: other,
    participants: [user],
    durationMinutes: 60,
    startTime: new Date(Date.now() + 600000),
    updatedAt: new Date(),
  };
  await Session.collection.insertOne({ ...base });
  const past = await Session.collection.insertOne({
    ...base,
    createdBy: user,
    participants: [other],
    startTime: new Date(Date.now() - 7200000),
  });
  await mongoose
    .model("Review")
    .collection.insertOne({
      session: past.insertedId,
      reviewer: other,
      university,
      rating: 4,
      createdAt: new Date(),
    });
  const ride = {
    area: "North",
    creator: other,
    university,
    passengerPreference: "Anyone",
    transportType: "Car",
    requests: [{ user, status: "approved" }],
    status: "Full",
    seatsAvailable: 1,
    updatedAt: new Date(),
  };
  await Ride.collection.insertOne({
    ...ride,
    departureAt: new Date(Date.now() - 50000),
  });
  await Ride.collection.insertOne({
    ...ride,
    departureAt: new Date(Date.now() + 50000),
  });
  const get = async (path) =>
    (
      await api
        .get("/api/" + path)
        .set(auth)
        .expect(200)
    ).body;
  assert.equal((await get("account")).rating.average, 4);
  assert.equal((await get("sessions?q=%5BA%5D&category=Tennis")).length, 2);
  assert.equal((await get("sessions?q=.*")).length, 0);
  assert.equal((await get("carpools?q=north&transportType=Car")).length, 1);
  assert.equal((await get("carpools?transportType=Bike")).length, 0);
  for (const tab of ["joined", "past", "rides"])
    assert.equal((await get("account/activity?tab=" + tab)).length, 1);
  const updates = await get("account/notifications");
  assert.ok(updates.some((item) => item.unread));
  await api
    .post("/api/account/read")
    .set(auth)
    .send({ through: updates[0].at })
    .expect(204);
  assert.ok((await get("account/notifications")).every((item) => !item.unread));
  await api
    .delete("/api/account")
    .set(auth)
    .send({ password: "wrong" })
    .expect(403);
  await api.post("/api/auth/logout").set(auth).expect(200);
  await restore().expect(401);
  const again = await api
    .post("/api/auth/login")
    .send({ email, password })
    .expect(200);
  const header = { Authorization: "Bearer " + again.body.token };
  await api.delete("/api/account").set(header).send({ password }).expect(204);
  await api.get("/api/account").set(header).expect(401);
  assert.equal(await Session.countDocuments(), 1);
  assert.equal(await Session.countDocuments({ participants: user }), 0);
  assert.equal(
    await Ride.countDocuments({ status: "Open", requests: { $size: 0 } }),
    2,
  );
  assert.equal(await mongoose.model("Review").countDocuments(), 0);
});
