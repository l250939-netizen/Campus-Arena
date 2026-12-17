const {
  describe,
  it,
  before: beforeAll,
  after: afterAll,
  afterEach,
} = require("node:test");
const { expect } = require("expect");
const jest = require("jest-mock");
const {
  resolveAllowedOrigins,
  getServerConfig,
  validateDeployment,
} = require("../config");

describe("backend production config", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("fails closed on unspecified mode, weak secrets and insecure origins", () => {
    Object.assign(process.env, {
      NODE_ENV: "production",
      ACCESS_MODE: "private",
      BETA_EMAILS: "tester@example.org",
      APP_URL: "https://arena.example",
      CLIENT_ORIGIN: "https://arena.example",
      API_URL: "https://api.arena.example",
      SMTP_HOST: "smtp.example",
      SMTP_USER: "test",
      SMTP_PASS: "test",
      SUPPORT_EMAIL: "reports@example.org",
      JWT_SECRET: require("node:crypto").randomBytes(32).toString("hex"),
      MONGO_URI: "mongodb://localhost/example",
    });
    const validate = () => validateDeployment(getServerConfig());
    expect(validate).not.toThrow();
    process.env.API_URL = "http://localhost:5000";
    expect(validate).toThrow(/HTTPS/);
    process.env.JWT_SECRET = "weak";
    expect(validate).toThrow(/JWT_SECRET/);
    delete process.env.NODE_ENV;
    expect(validate).toThrow(/NODE_ENV/);
  });

  it("accepts a comma-separated production CORS allowlist", () => {
    process.env.NODE_ENV = "production";
    process.env.CLIENT_ORIGIN =
      "https://campusarena.app,https://admin.campusarena.app";

    expect(resolveAllowedOrigins()).toEqual([
      "https://campusarena.app",
      "https://admin.campusarena.app",
    ]);
  });

  it("falls back to local development origins when not configured", () => {
    process.env.NODE_ENV = "development";
    delete process.env.CLIENT_ORIGIN;

    expect(resolveAllowedOrigins()).toEqual([
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ]);
  });

  it("exposes the app configuration needed for deployments", () => {
    process.env.NODE_ENV = "production";
    process.env.PORT = "8080";
    process.env.APP_URL = "https://campusarena.app";
    process.env.CLIENT_ORIGIN = "https://campusarena.app";

    const config = getServerConfig();

    expect(config.isProduction).toBe(true);
    expect(config.port).toBe(8080);
    expect(config.appUrl).toBe("https://campusarena.app");
    expect(config.allowedOrigins).toContain("https://campusarena.app");
  });
});
