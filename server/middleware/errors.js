module.exports = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.name === "VersionError"
      ? 409
      : ["ValidationError", "CastError"].includes(error.name)
        ? 400
        : [400, 403, 404, 413, 415].includes(error.status)
          ? error.status
          : 503;
  console.error("Request failed", res.get("X-Request-Id"), error.name, status);
  res.status(status).json({
    message:
      status === 503
        ? "Service temporarily unavailable."
        : status === 409
          ? "Record changed. Refresh and retry."
          : "Request rejected.",
  });
};
