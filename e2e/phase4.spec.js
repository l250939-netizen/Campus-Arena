const { test, expect } = require("@playwright/test");
const database = require("../server/tests/database");
process.env.JWT_SECRET = require("node:crypto").randomBytes(32).toString("hex");
process.env.SMTP_HOST = "";
const app = require("../server/app");
let server, origin;
const password = require("node:crypto").randomBytes(16).toString("hex");
const email = "phase4@example.org";
test.beforeAll(async () => {
  await database.start();
  const User = require("../server/models/User");
  const host = await User.create({
    email: "host@example.org",
    emailVerified: true,
    fullName: "Test Host",
    passwordHash: "unused",
  });
  await User.create({
    email,
    emailVerified: true,
    fullName: "Test Guest",
    passwordHash: await require("../server/node_modules/bcryptjs").hash(
      password,
      10,
    ),
  });
  await require("../server/models/Session").insertMany(
    Array.from({ length: 48 }, (_, i) => ({
      title: "Practice " + i,
      createdBy: host._id,
      location: "Court",
      category: "Tennis",
      durationMinutes: 60,
      startTime: new Date(Date.now() + 3600000),
      maxParticipants: 6,
    })),
  );
  server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await database.stop();
});

for (const [name, width, height, touch] of [
  ["phone", 360, 800, true],
  ["tablet", 820, 1180, true],
  ["desktop", 1440, 900, false],
]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test("recovers sleeping reads, avoids duplicate writes and pages correctly", async ({
      page,
    }) => {
      let reads = 0,
        writes = 0,
        rides = 0;
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));
      page.on("request", (req) => {
        if (req.url().includes("/api/carpools")) rides++;
      });
      await page.route(/\/api\/sessions\?offset=0$/, (route) => {
        reads++;
        return reads === 1
          ? route.fulfill({ status: 503, body: "Waking up" })
          : route.continue();
      });
      await page.route("**/api/sessions/*/join", (route) => {
        writes++;
        return route.fulfill({ status: 503, body: "Unavailable" });
      });
      async function fit() {
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      await page.goto(origin);
      const form = page.locator(".auth-form");
      await form.locator("[name=email]").fill(email);
      await form.locator("[name=password]").fill(password);
      await form.locator("button[type=submit]").click();
      await expect(page.getByText(/Waiting for the server/)).toBeVisible();
      const next = page.getByRole("button", { name: "Next", exact: true });
      await expect(next).toBeVisible({ timeout: 10000 });
      expect(reads).toBe(2);
      expect(rides).toBe(0);
      await fit();
      await next.click();
      await expect(page.getByText("Page 2", { exact: true })).toBeVisible();
      await expect(next).toHaveCount(0);
      await page.getByRole("button", { name: "Previous", exact: true }).click();
      await expect(next).toBeVisible();
      await page
        .getByRole("button", { name: /Join Session/ })
        .first()
        .click();
      await expect(
        page.getByText(/Could not confirm the request/),
      ).toBeVisible();
      expect(writes).toBe(1);
      await page
        .getByRole("navigation", { name: "Campus activities" })
        .getByText("Carpools")
        .click();
      await expect(page.getByText(/No carpools available yet/)).toBeVisible();
      await fit();
      expect(rides).toBe(3);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });
  });
}
