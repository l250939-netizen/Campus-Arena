// Keep response sizes bounded for every feed.
exports.page = (query, req) => {
  const offset = Number(req.query.offset || 0);
  return query
    .skip(
      Number.isSafeInteger(offset) && offset >= 0 && offset <= 100000
        ? offset
        : 0,
    )
    .limit(24);
};
