const { before, after, it } = require("node:test");
const assert = require("node:assert/strict");
const database = require("./database");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const request = require("supertest");
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.SMTP_HOST = "";
const app = require("../app");
const { backup, restore } = require("../backup");
const User = require("../models/User");
const Session = require("../models/Session");
const { createToken } = require("../services/auth");
const api = request(app);
let user, auth;
before(async () => {
  await database.start();
  user = await User.create({
    email: "external@example.org",
    passwordHash: "fixture",
    fullName: "Example",
    emailVerified: true,
  });
  auth = { Authorization: "Bearer " + createToken(user) };
  const startTime = new Date(Date.now() + 3600000);
  await Session.insertMany(
    Array.from({ length: 48 }, (_, i) => ({
      title: "Test " + i,
      createdBy: user._id,
      location: "Court",
      category: "Tennis",
      durationMinutes: 60,
      startTime,
      maxParticipants: 6,
    })),
  );
});
after(database.stop);
it("paginates tied records without a phantom last page", async () => {
  const first = await api
    .get("/api/sessions")
    .set(auth)
    .expect("X-Has-More", "true")
    .expect(200);
  const last = await api
    .get("/api/sessions?offset=24")
    .set(auth)
    .expect("X-Has-More", "false")
    .expect(200);
  assert.equal(
    new Set([...first.body, ...last.body].map((row) => row._id)).size,
    48,
  );
  await api.get("/api/sessions?offset=-1").set(auth).expect(400);
  await api.get("/api/sessions?offset=999999").set(auth).expect(400);
  const plan = await Session.find({
    university: user.university,
    createdBy: user._id,
  })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(24)
    .explain("executionStats");
  assert.equal(plan.executionStats.nReturned, 24);
  assert.ok(plan.executionStats.totalDocsExamined <= 24);
  assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /IXSCAN/);
});
it("rejects broken credentials, unsafe inputs and role changes without leaking secrets", async () => {
  await api.get("/api/account").expect(401);
  await api
    .get("/api/account")
    .set("Authorization", auth.Authorization + "bad")
    .expect(401);
  await api.get("/api/safety/admin/users").set(auth).expect(403);
  await api
    .patch("/api/account")
    .set(auth)
    .send({
      fullName: "Member",
      bio: "",
      admin: true,
      suspended: true,
      emailVerified: false,
    })
    .expect(200);
  const result = await api
    .get("/api/auth/me")
    .set(auth)
    .expect("Cache-Control", "no-store")
    .expect("X-Content-Type-Options", "nosniff")
    .expect("Content-Security-Policy", /frame-ancestors 'none'/)
    .expect(200);
  assert.equal(result.body.user.admin, false);
  assert.equal(result.body.user.emailVerified, true);
  assert.equal(result.body.user.passwordHash, undefined);
  await api
    .post("/api/auth/login")
    .send({ email: {}, password: [] })
    .expect(400);
  await api
    .post("/api/auth/login")
    .send({ email: "x".repeat(26000) })
    .expect(413);
});
it("checks the HTTPS provider contract and sanitizes failures without sending email", async () => {
  const provider = require("../services/brevo");
  const env = {
    MAIL_FROM: "team@example.org",
    BREVO_API_KEY: randomBytes(16).toString("hex"),
  };
  const calls = [];
  const mail = provider(env, async (url, options) => {
    calls.push({ url, options });
    return new Response(null, { status: 201 });
  });
  assert.ok(await mail.verify());
  await mail.send({
    to: user.email,
    subject: "Verification",
    html: "<p>Verify</p>",
    text: "Verify",
    replyTo: "reply@example.org",
  });
  assert.equal(calls[0].url, "https://api.brevo.com/v3/account");
  assert.equal(calls[1].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(calls[1].options.headers["api-key"], env.BREVO_API_KEY);
  const data = JSON.parse(calls[1].options.body);
  assert.equal(data.to[0].email, user.email);
  assert.equal(data.sender.email, env.MAIL_FROM);
  assert.equal(data.replyTo.email, "reply@example.org");
  assert.equal(data.htmlContent, "<p>Verify</p>");
  const fail = provider(
    env,
    async () => new Response("private", { status: 429 }),
  );
  assert.equal(await fail.verify(), false);
  await assert.rejects(fail.send({ to: user.email }), {
    message: "Email delivery is unavailable.",
  });
});
it("recovers encrypted BSON data and indexes only into a fresh database", async (t) => {
  const temp = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "arena-"),
  );
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const file = path.join(temp, "test.arena-backup");
  const secret = randomBytes(32).toString("hex");
  const source = mongoose.connection.db;
  const target = mongoose.connection.getClient().db("arena_recovery");
  const count = await backup(source, file, secret);
  const bytes = await fs.readFile(file);
  assert.equal(bytes.includes(Buffer.from(user.email)), false);
  await assert.rejects(restore(source, file, secret), /empty database/);
  await assert.rejects(restore(target, file, randomBytes(32).toString("hex")));
  const corrupt = Buffer.from(bytes);
  corrupt[17] ^= 1;
  await fs.writeFile(file, corrupt);
  await assert.rejects(restore(target, file, secret));
  assert.equal(await target.listCollections().hasNext(), false);
  await fs.writeFile(file, bytes);
  assert.equal(await restore(target, file, secret), count);
  assert.equal(
    (await target.collection("users").findOne({ _id: user._id })).email,
    user.email,
  );
  assert.equal(
    await target
      .collection("sessions")
      .countDocuments({ createdBy: user._id, startTime: { $type: "date" } }),
    48,
  );
  await assert.rejects(
    target.collection("users").insertOne({ email: user.email }),
    { code: 11000 },
  );
  for (const { name } of await source.listCollections().toArray()) {
    const indexes = async (db) =>
      (await db.collection(name).indexes()).map((i) => i.name).sort();
    assert.deepEqual(await indexes(target), await indexes(source));
  }
});
it("serves concurrent read traffic on isolated local data", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => server.close());
  const client = request(server);
  const endpoints = [
    "sessions",
    "sessions/my",
    "carpools",
    "account/notifications",
    "account/activity?tab=joined",
  ];
  const times = [];
  const start = performance.now();
  await Promise.all(
    Array.from({ length: 10 }, async (_, worker) => {
      for (let i = 0; i < 12; i++) {
        const before = performance.now();
        const res = await client
          .get("/api/" + endpoints[(i + worker) % endpoints.length])
          .set(auth)
          .expect(200);
        assert.ok(Array.isArray(res.body) && res.body.length <= 24);
        times.push(performance.now() - before);
      }
    }),
  );
  const elapsed = performance.now() - start;
  times.sort((a, b) => a - b);
  t.diagnostic(
    "120 requests / 10 workers, " +
      (120000 / elapsed).toFixed(1) +
      " req/s, median " +
      times[59].toFixed(0) +
      " ms, p95 " +
      times[113].toFixed(0) +
      " ms",
  );
});

it("leases recovery delivery, retries outages and expires stale requests", async () => {
  const recovery = require("../services/recovery");
  const job = await recovery.enqueue(user.email);
  assert.ok(job);
  assert.equal(await recovery.enqueue(user.email), null);
  await assert.rejects(
    recovery.deliver(job._id, async () => {
      throw Error("offline");
    }),
  );
  await User.updateOne(
    { _id: user._id },
    { $set: { recoveryDue: new Date(0) } },
  );
  let sent = 0;
  const send = async (message) => {
    assert.equal(message.to, user.email);
    sent++;
  };
  await Promise.all([
    recovery.deliver(job._id, send),
    recovery.deliver(job._id, send),
  ]);
  assert.equal(sent, 1);
  const saved = await User.findById(user._id).select(
    "+resetHash +recoveryQueued",
  );
  assert.ok(saved.resetHash);
  assert.equal(saved.recoveryQueued, undefined);
  await User.updateOne(
    { _id: user._id },
    { $set: { recoveryDue: new Date(0), recoveryQueued: new Date(0) } },
  );
  await recovery.retry();
  assert.equal(
    await User.countDocuments({ recoveryDue: { $exists: true } }),
    0,
  );
});
