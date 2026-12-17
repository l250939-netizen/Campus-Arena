const smtp = require("../utils/smtpService");

function createEmailService(provider) {
  return {
    requiredSettings: provider.requiredSettings,
    isEmailConfigured: () => provider.configured(),
    verifyEmailConnection: () => provider.verify(),
    sendEmail: (message) => provider.send(message),
  };
}
const mode = process.env.EMAIL_PROVIDER || "smtp";
if (!["smtp", "brevo"].includes(mode)) throw Error("Unknown EMAIL_PROVIDER");
const email = createEmailService(
  mode === "brevo"
    ? require("./brevo")()
    : {
        requiredSettings: ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"],
        configured: smtp.isSmtpConfigured,
        verify: smtp.verifySmtpConnection,
        send: smtp.sendEmail,
      },
);
module.exports = { ...email, createEmailService };
