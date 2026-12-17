// An empty or invalid production list must never open registration.
function mode() {
  return (
    process.env.ACCESS_MODE ??
    (process.env.NODE_ENV === "production" ? "private" : "public")
  );
}
function addresses() {
  return (process.env.BETA_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
function validate() {
  if (mode() === "public") return;
  const list = addresses();
  if (
    mode() !== "private" ||
    !list.length ||
    list.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  )
    throw Error("Set ACCESS_MODE and a valid private BETA_EMAILS list");
}
const allowed = (email) =>
  mode() === "public" ||
  (mode() === "private" &&
    typeof email === "string" &&
    addresses().includes(email.trim().toLowerCase()));
const filter = () =>
  mode() === "public"
    ? {}
    : { email: { $in: mode() === "private" ? addresses() : [] } };
module.exports = { allowed, filter, validate };
