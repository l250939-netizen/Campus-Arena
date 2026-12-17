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

const User = require("../models/User");
const Session = require("../models/Session");
const Carpool = require("../models/Carpool");
const { createToken } = require("../services/auth");
const { Audit, Report } = require("../models/Safety");
const api = request(app);
const auth = (u) => ({ Authorization: "Bearer " + createToken(u) });
const post = (who, path, body) =>
  api
    .post("/api/safety/" + path)
    .set(auth(who))
    .send(body);
const get = (who, path) => api.get("/api/" + path).set(auth(who));
const member = (name) =>
  User.create({
    fullName: name,
    email: name + "@example.org",
    passwordHash: "unused",
    emailVerified: true,
  });
it("keeps campus moderation private and enforces two-way blocks and revocation", async () => {
  const [admin, host, rider, outsider] = await Promise.all(
    ["moderator", "driver", "passenger", "outsider"].map(member),
  );
  process.env.ADMIN_USER_IDS = admin.id;
  await User.collection.updateOne(
    { _id: outsider._id },
    { $set: { university: "Other" } },
  );
  const session = await Session.create({
    title: "Campus doubles",
    category: "Tennis",
    createdBy: host._id,
    participants: [rider._id],
    location: "Court",
    startTime: new Date(Date.now() + 7200000),
    durationMinutes: 60,
    maxParticipants: 5,
  });
  const ride = (
    await Carpool.collection.insertOne({
      university: host.university,
      creator: host._id,
      area: "Downtown",
      journeyType: "To Uni",
      status: "Full",
      passengerPreference: "Anyone",
      departureAt: new Date(Date.now() + 7200000),
      requests: [
        {
          _id: new mongoose.Types.ObjectId(),
          user: rider._id,
          status: "approved",
        },
      ],
      seatsAvailable: 1,
    })
  ).insertedId;
  const report = {
    kind: "ride",
    resource: ride,
    category: "Unsafe ride",
    details: "Vehicle did not match",
  };
  await get(rider, "safety/admin").expect(403);
  await post(host, "admin/users/" + rider.id, {
    action: "Suspend",
    reason: "invalid",
  }).expect(403);
  await post(outsider, "report", report).expect(404);
  await post(host, "report", report).expect(404);
  await post(rider, "report", report).expect(201);
  const dashboard = (await get(admin, "safety/admin").expect(200)).body;
  assert.equal(dashboard.open, 1);
  assert.equal(dashboard.members, 3);
  const users = (await get(admin, "safety/admin/users").expect(200)).body;
  assert.ok(
    users.every(
      (u) => !u.passwordHash && !u.tokenVersion && u._id !== outsider.id,
    ),
  );
  const manage = (u, action) =>
    post(admin, "admin/users/" + u.id, { action, reason: "Safety review" });
  await manage(outsider, "Suspend").expect(404);
  await manage(admin, "Suspend").expect(403);
  await post(rider, "block", { kind: "session", resource: session.id }).expect(
    204,
  );
  assert.equal((await get(rider, "sessions")).body.length, 0);
  await get(rider, "carpools/" + ride).expect(404);
  await api
    .post("/api/sessions/" + session.id + "/join")
    .set(auth(rider))
    .expect(404);
  assert.equal((await Session.findById(session.id)).participants.length, 0);
  assert.equal((await Carpool.findById(ride)).status, "Open");
  const block = (await get(rider, "safety/blocks")).body[0];
  assert.equal(block.subject, undefined);
  await api
    .delete("/api/safety/blocks/" + block._id)
    .set(auth(host))
    .expect(404);
  await api
    .delete("/api/safety/blocks/" + block._id)
    .set(auth(rider))
    .expect(204);
  assert.equal((await get(rider, "sessions")).body.length, 1);
  const item = (await get(admin, "safety/admin/reports")).body[0];
  await post(admin, "admin/reports/" + item._id, {
    action: "Remove",
    reason: "Unsafe details",
  }).expect(204);
  assert.equal((await Carpool.findById(ride)).status, "Cancelled");
  assert.equal(
    (await Carpool.findById(ride)).area,
    "Ride removed by moderator",
  );
  assert.equal((await Report.findById(item._id)).status, "Resolved");
  await manage(host, "Suspend").expect(204);
  await get(host, "auth/me").expect(401);
  assert.equal((await get(rider, "sessions")).body.length, 0);
  await manage(host, "Reactivate").expect(204);
  await get(host, "auth/me").expect(401);
  await get(await User.findById(host.id), "auth/me").expect(200);
  const audit = (await get(admin, "safety/admin/audit")).body;
  assert.equal(audit.length, 6);
  assert.ok(audit.every((entry) => entry.outcome === "Completed"));
  assert.equal(await Audit.countDocuments({ university: "Other" }), 0);
});
