// A single post-release probe. Never send credentials or keep a sleeping host awake.
const { URL } = require("node:url");
async function check(origin, transport = fetch) {
  const url = new URL(origin);
  if (url.origin !== origin || url.protocol !== "https:")
    throw Error("Expected a bare HTTPS frontend origin");
  for (const route of [
    "/api/live",
    "/api",
    "/api/auth/me",
    "/",
    "/verify-email",
    "/reset-password",
  ]) {
    const response = await transport(origin + route, {
      redirect: "error",
      signal: AbortSignal.timeout(90000),
    });
    if (response.status !== (route === "/api/auth/me" ? 401 : 200))
      throw Error("Unexpected status for " + route);
    if (route.startsWith("/api")) {
      const data = await response.json();
      if (
        (route === "/api" && data.ready !== true) ||
        (route === "/api/live" && data.live !== true) ||
        !response.headers.get("cache-control")?.includes("no-store")
      )
        throw Error("Failed readiness or caching policy");
    } else if (
      !response.headers.has("content-security-policy") ||
      !(await response.text()).includes('id="root"')
    )
      throw Error("Missing frontend or policy");
  }
}
module.exports = check;
if (require.main === module)
  check(process.argv[2])
    .then(() => console.log("Beta probes passed"))
    .catch(() => {
      console.error(
        "Beta probe failed. Check the origin, service logs and readiness.",
      );
      process.exitCode = 1;
    });
