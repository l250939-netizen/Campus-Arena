// Never log query strings, paths, client identifiers, cookies or request bodies.
module.exports = function monitor(req, res, next) {
  if (process.env.NODE_ENV === "production") {
    const start = performance.now();
    res.once("finish", () => {
      const durationMs = Math.round(performance.now() - start);
      if (res.statusCode >= 500 || res.statusCode === 429 || durationMs >= 2000)
        console.warn(
          JSON.stringify({
            event: "api_health",
            requestId: res.get("X-Request-Id"),
            status: res.statusCode,
            durationMs,
          }),
        );
    });
  }
  next();
};
