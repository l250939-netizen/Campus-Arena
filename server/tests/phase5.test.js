const { before, after, it } = require("node:test");
const assert = require("node:assert/strict");
const database = require("./database");

const request = require("supertest");
process.env.JWT_SECRET = require("node:crypto").randomUUID();
process.env.SMTP_HOST = "";
const app = require("../app");
before(database.start);
after(database.stop);

const User = require("../models/User");
const { createToken } = require("../services/auth");
const access = require("../services/access");
const api = request(app);
const email = "tester@example.org";
process.env.ACCESS_MODE = "private";
process.env.BETA_EMAILS = "  Tester@EXAMPLE.ORG, guest@nu.edu.pk ";
it("admits invited external and university accounts, denies others and revokes removed invitations", async () => {
  access.validate();
  assert.ok(access.allowed("guest@nu.edu.pk"));
  assert.equal(access.allowed("someone@nu.edu.pk"), false);
  const password = require("node:crypto").randomBytes(18).toString("hex");
  const register = (address) =>
    api
      .post("/api/auth/register")
      .send({
        email: address,
        fullName: "Guest User",
        password,
        confirmPassword: password,
        university: "FAST Islamabad",
      });
  await register("stranger@example.org").expect(403);
  assert.equal(await User.countDocuments(), 0);
  const registered = await register(email).expect(201);
  await api
    .post("/api/auth/verify-email")
    .send({ token: registered.body.verificationToken })
    .expect(200);
  const login = () =>
    api.post("/api/auth/login").send({ email, password, remember: true });
  const result = await login().expect(200);
  const auth = { Authorization: "Bearer " + result.body.token };
  const submit = (body) =>
    api.post("/api/account/feedback").set(auth).send(body);
  await submit({ rating: 0, comment: "test" }).expect(400);
  await submit({
    rating: 4,
    comment: "Very helpful",
    university: "other",
  }).expect(201);
  await api.get("/api/safety/admin/feedback").set(auth).expect(403);
  const admin = await User.create({
    email: "guest@nu.edu.pk",
    emailVerified: true,
    fullName: "Beta Admin",
    passwordHash: "unused",
  });
  process.env.ADMIN_USER_IDS = admin.id;
  const feedback = await api
    .get("/api/safety/admin/feedback")
    .set("Authorization", "Bearer " + createToken(admin))
    .expect(200);
  assert.equal(feedback.body[0].comment, "Very helpful");
  assert.equal(feedback.body[0].author, undefined);
  process.env.BETA_EMAILS = admin.email;
  await api.get("/api/auth/me").set(auth).expect(401);
  await login().expect(401);
  await api
    .post("/api/auth/restore")
    .set("Cookie", result.headers["set-cookie"][0].split(";")[0])
    .send({ id: result.body.user.id })
    .expect(401);
  await api.post("/api/auth/forgot-password").send({ email }).expect(202);
  assert.equal(
    await User.countDocuments({ recoveryQueued: { $exists: true } }),
    0,
  );
  process.env.BETA_EMAILS = "";
  assert.throws(access.validate);
  assert.equal(access.allowed(email), false);
});
it("supports the release probe and rejects an unhealthy backend", async () => {
  const check = require("../check-beta");
  const transport = async (url) => {
    const path = new URL(url).pathname;
    if (!path.startsWith("/api"))
      return new Response('<div id="root"></div>', {
        headers: { "content-security-policy": "default-src 'self'" },
      });
    const res = await api.get(path);
    return new Response(res.text, { status: res.status, headers: res.headers });
  };
  await check("https://beta.example.org", transport);
  await assert.rejects(
    check(
      "https://beta.example.org",
      async () => new Response("offline", { status: 503 }),
    ),
  );
});

it("prepares same-origin Vercel routes without putting the allowlist in the browser", async () => {
  process.env.BETA_API_ORIGIN = "https://arena-test.onrender.com";
  const { config } = await import("../../client/vercel.ts");
  assert.equal(config.git.deploymentEnabled, false);
  assert.ok(
    config.rewrites.some(
      (route) =>
        route.destination === "https://arena-test.onrender.com/api/:path*",
    ),
  );
  assert.equal(
    config.rewrites.filter((route) => route.destination === "/index.html")
      .length,
    3,
  );
  assert.ok(!JSON.stringify(config).includes(email));
});
