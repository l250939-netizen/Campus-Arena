// Read one extra row instead of counting the entire collection.
const size = 24;
const maxOffset = 100000;
exports.page = async (query, req) => {
  const raw = req.query.offset ?? "0";
  if (
    typeof raw !== "string" ||
    !/^\d{1,6}$/.test(raw) ||
    Number(raw) > maxOffset
  )
    throw Object.assign(Error("Invalid offset"), { status: 400 });
  const offset = Number(raw);
  const items = await query.skip(offset).limit(size + 1);
  req.res.set(
    "X-Has-More",
    String(items.length > size && offset + size <= maxOffset),
  );
  return items.slice(0, size);
};
