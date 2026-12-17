// Only search fields already visible to the viewer.
exports.applySearch = (filter, query, field, facet) => {
  const text = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  if (text)
    filter[field] = new RegExp(
      text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
  if (typeof query[facet] === "string" && query[facet])
    filter[facet] = query[facet].slice(0, 60);
};
