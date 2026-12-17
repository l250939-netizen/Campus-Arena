import { useState } from "react";
export default function FeedSearch({ field, options, facet, onSearch }) {
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("");
  function apply(q, choice) {
    if (!q.trim() && !choice) {
      onSearch("");
      return;
    }
    onSearch(new URLSearchParams({ q: q.trim(), [facet]: choice }).toString());
  }
  return (
    <form
      className="feed-search"
      role="search"
      aria-label={field}
      onSubmit={(e) => {
        e.preventDefault();
        apply(text, filter);
      }}
    >
      <input
        type="search"
        aria-label={field}
        placeholder={field}
        maxLength={60}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value) apply("", filter);
        }}
      />
      <select
        aria-label={facet === "category" ? "Session category" : "Vehicle"}
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value);
          apply(text, e.target.value);
        }}
      >
        <option value="">
          {facet === "category" ? "All categories" : "All vehicles"}
        </option>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <button>Search</button>
    </form>
  );
}
