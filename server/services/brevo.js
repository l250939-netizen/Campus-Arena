// HTTPS alternative for hosts that restrict outbound SMTP.
function brevo(env = process.env, transport = globalThis.fetch) {
  const configured = () =>
    Boolean(
      env.BREVO_API_KEY && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.MAIL_FROM),
    );
  async function call(path, payload) {
    if (!configured()) throw Error("Email provider unavailable.");
    try {
      const response = await transport("https://api.brevo.com/v3/" + path, {
        method: payload ? "POST" : "GET",
        headers: {
          "api-key": env.BREVO_API_KEY,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        body: payload ? JSON.stringify(payload) : undefined,
      });
      await response.body?.cancel();
      if (!response.ok) throw Error();
    } catch {
      // Do not propagate provider responses, credentials or recipient information.
      throw Error("Email delivery is unavailable.");
    }
  }
  return {
    requiredSettings: ["BREVO_API_KEY", "MAIL_FROM"],
    configured,
    async verify() {
      try {
        await call("account");
        return true;
      } catch {
        return false;
      }
    },
    async send({ to, subject, text, html, replyTo }) {
      await call("smtp/email", {
        sender: { name: "CampusArena", email: env.MAIL_FROM },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
        replyTo: replyTo ? { email: replyTo } : undefined,
      });
    },
  };
}
module.exports = brevo;
