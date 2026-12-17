const { test, expect } = require("@playwright/test");
const database = require("../server/tests/database");
process.env.JWT_SECRET = require("node:crypto").randomBytes(32).toString("hex");
process.env.SMTP_HOST = "";
const app = require("../server/app");
let server, origin;
test.beforeAll(async () => {
  await database.start();
  server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
});
test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await database.stop();
});

test("private sessions, external emails and shared browser logout", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const password = require("node:crypto").randomBytes(18).toString("hex");
  async function account(name) {
    const email = name.toLowerCase() + "@example.org";
    const result = await request.post(origin + "/api/auth/register", {
      data: {
        email,
        fullName: name,
        password,
        confirmPassword: password,
        university: "FAST Islamabad",
      },
    });
    expect(result.status()).toBe(201);
    const { verificationToken } = await result.json();
    await page.goto(origin + "/verify-email#token=" + verificationToken);
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page.getByText(/Email verified successfully/)).toBeVisible();
    return email;
  }
  async function login(email) {
    const form = page.locator(".auth-form");
    await form.locator("[name=email]").fill(email);
    await form.locator("[name=password]").fill(password);
    await form.locator("button[type=submit]").click();
    await expect(page.getByText(/Welcome, /)).toBeVisible();
  }
  async function inspectScreen(name) {
    await page.evaluate(() => document.fonts.ready);
    if (process.env.ARENA_SCREENSHOTS)
      await page.screenshot({
        path: "test-results/" + name + ".png",
        fullPage: true,
      });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await page.goto(origin);
  await inspectScreen("login");
  for (const title of ["Privacy policy", "Terms and conditions"]) {
    await page.getByRole("button", { name: title }).click();
    await page
      .getByRole("dialog", { name: title })
      .getByRole("button", { name: "Close", exact: true })
      .click();
  }
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByLabel("Full name")).toBeVisible();
  await inspectScreen("register");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const a = await account("Host");
  const b = await account("Rider");
  const response = await request.post(origin + "/api/auth/login", {
    data: { email: a, password },
  });
  const { token } = await response.json();
  const created = await request.post(origin + "/api/sessions", {
    headers: { Authorization: "Bearer " + token },
    data: {
      title: "Campus doubles",
      location: "Private court",
      category: "Tennis",
      startTime: new Date(Date.now() + 3600000).toISOString(),
      durationMinutes: 30,
      maxParticipants: 3,
    },
  });
  expect(created.status()).toBe(201);
  await page.getByLabel(/Keep me signed in/).check();
  await login(a);
  await page.reload();
  await expect(page.getByText(/Welcome, /)).toBeVisible();
  await expect(page.getByText("Campus doubles")).toHaveCount(2);
  await inspectScreen("dashboard");
  await expect(page.getByRole("button", { name: /Join Session/ })).toHaveCount(
    0,
  );
  await page.getByText("Report a bug", { exact: true }).click();
  await expect(page.locator(".bug-report-form [name=email]")).toHaveValue(a);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: /Log out/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByLabel(/Keep me signed in/)).not.toBeChecked();
  await inspectScreen("mobile");
  await login(b);
  const nav = page.getByRole("navigation", { name: "Campus activities" });
  await nav.getByText("Carpools").click();
  await page.getByRole("button", { name: /Offer a ride/ }).click();
  await expect(page.locator(".carpool-form")).toBeVisible();
  await inspectScreen("rides");
  await nav.getByText(/Create session/).click();
  await expect(page.locator(".session-form")).toBeVisible();
  await inspectScreen("create");
  await nav.getByText("Sessions", { exact: true }).click();
  await expect(page.getByText("Campus doubles")).toHaveCount(1);
  await expect(page.getByText(/Private court/)).toHaveCount(0);
  await inspectScreen("browse");
  await page.getByRole("button", { name: "Report session" }).click();
  await page
    .getByLabel("What happened?")
    .fill("Session details look incorrect");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(
    page.getByText(/Report submitted for campus review/),
  ).toBeVisible();
  const search = page.getByRole("searchbox", {
    name: "Search by session title",
  });
  await search.fill("unmatched");
  await search.press("Enter");
  await expect(page.getByText("No matching sessions")).toBeVisible();
  await search.clear();
  await expect(page.getByText("Campus doubles")).toBeVisible();
  await page.getByRole("button", { name: /Join Session/ }).click();
  await expect(page.getByRole("button", { name: /Joined/ })).toBeDisabled();
  await expect(page.getByText(/Private court/)).toBeVisible();
  await page.getByText("Report a bug", { exact: true }).click();
  await expect(page.locator(".bug-report-form [name=email]")).toHaveValue(b);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await nav.getByText("My activity").click();
  await expect(page.getByText(/Private court/)).toBeVisible();
  await inspectScreen("activity");
  await nav.getByText("Notifications").click();
  await page.getByText("Mark all as read").click();
  await expect(page.getByText("Mark all as read")).toHaveCount(0);
  await nav.getByText("Profile").click();
  await page.getByLabel("Bio").fill("Weekend tennis");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.getByText("Share feedback", { exact: true }).click();
  await page.getByLabel("How was your experience?").selectOption("4");
  await page
    .getByLabel("What worked well or needs improvement?")
    .fill("Tennis booking was easy");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(
    page.getByText("Thank you. Your feedback was saved."),
  ).toBeVisible();
  await inspectScreen("profile");
  const Session = require("../server/models/Session");
  await Session.updateOne(
    { title: "Campus doubles" },
    { $set: { startTime: new Date(Date.now() - 7200000) } },
  );
  await page.getByRole("button", { name: /Log out/ }).click();
  await login(a);
  await page.getByRole("button", { name: "Present", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Present", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Log out/ }).click();
  await login(b);
  await page.getByRole("button", { name: "Check Review Eligibility" }).click();
  await page.getByRole("button", { name: "Submit Review" }).click();
  await expect(
    page.getByText("You have already reviewed this session."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Block host" }).click();
  await page.getByRole("button", { name: "Confirm block" }).click();
  await expect(page.getByText("Campus doubles")).toHaveCount(0);
  await nav.getByText("Profile").click();
  await page.getByText("Blocked accounts").click();
  await page.getByRole("button", { name: "Unblock" }).click();
  await expect(page.getByText("No blocked accounts.")).toBeVisible();
  await page.getByRole("button", { name: /Log out/ }).click();
  const c = await account("Moderator");
  process.env.ADMIN_USER_IDS = (
    await require("../server/models/User").findOne({ email: c })
  ).id;
  await login(c);
  await nav.getByText("Admin").click();
  await expect(page.getByText("Session details look incorrect")).toBeVisible();
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByLabel("Reason for the audit log").fill("Resolved offline");
  await page.getByRole("button", { name: "Confirm dismiss" }).click();
  await expect(page.getByText("Action recorded.")).toBeVisible();
  await page.getByRole("button", { name: "Audit", exact: true }).click();
  await expect(page.getByText("Resolved offline")).toBeVisible();
  await page.getByRole("button", { name: "Feedback", exact: true }).click();
  await expect(page.getByText("Tennis booking was easy")).toBeVisible();
  await inspectScreen("admin");
  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});
