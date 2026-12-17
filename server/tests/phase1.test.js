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

it("allows external email verification and prevents cross-campus reads and writes", async () => {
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
    .send({ email, password })
    .expect(200);
  const auth = { Authorization: "Bearer " + login.body.token };
  const other = "Test Campus";
  const session = await api
    .post("/api/sessions")
    .set(auth)
    .send({
      university: other,
      title: "Test session",
      category: "Futsal",
      audience: "All",
      location: "Main field",
      startTime: new Date(Date.now() + 86400000),
      durationMinutes: 60,
      maxParticipants: 5,
    })
    .expect(201);
  assert.equal(session.body.university, university);
  const user = await mongoose.model("User").findOne({ email });
  const ride = await mongoose
    .model("Carpool")
    .collection.insertOne({
      creator: user._id,
      university,
      departureAt: new Date(Date.now() + 86400000),
      requests: [],
      passengerPreference: "Anyone",
    });
  await api
    .get("/api/carpools/" + ride.insertedId)
    .set(auth)
    .expect(200);
  // Simulate onboarding a second campus without opening registration for it.
  await mongoose
    .model("User")
    .collection.updateOne({ _id: user._id }, { $set: { university: other } });
  for (const path of ["sessions", "sessions/my", "carpools", "carpools/my"]) {
    const response = await api
      .get("/api/" + path)
      .query({ university })
      .set(auth)
      .expect(200);
    assert.deepEqual(response.body, []);
  }
  const id = session.body._id;
  await api
    .post("/api/sessions/" + id + "/join")
    .set(auth)
    .expect(404);
  await api
    .delete("/api/sessions/" + id)
    .set(auth)
    .expect(404);
  await api
    .get("/api/reviews/session/" + id)
    .set(auth)
    .expect(404);
  await api
    .get("/api/carpools/" + ride.insertedId)
    .set(auth)
    .expect(404);
  await api
    .delete("/api/carpools/" + ride.insertedId)
    .set(auth)
    .expect(404);
});

it("supports private local storage and rejects filename traversal", async (t) => {
  const fs = require("node:fs/promises");
  const dir = await fs.mkdtemp(
    require("node:path").join(require("node:os").tmpdir(), "arena-"),
  );
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const store = require("../services/storage").localStorage(dir);
  const key = await store.put(Buffer.from("sample"));
  assert.equal((await store.get(key)).toString(), "sample");
  assert.throws(() => store.get("../secret"), /Invalid storage key/);
  await store.remove(key);
  await assert.rejects(store.get(key), { code: "ENOENT" });
});

it("can replace SMTP without sending live mail", async () => {
  const mail = require("../services/email").createEmailService({
    requiredSettings: [],
    configured: () => true,
    verify: async () => true,
    send: async (message) => message.to,
  });
  assert.equal(mail.isEmailConfigured(), true);
  assert.equal(await mail.verifyEmailConnection(), true);
  assert.equal(
    await mail.sendEmail({ to: "tester@example.org" }),
    "tester@example.org",
  );
});
