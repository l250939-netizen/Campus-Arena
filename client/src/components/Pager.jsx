export default function Pager({ feed }) {
  return (
    <div className="feed-nav">
      {feed.error && (
        <p role="alert">
          {feed.error}{" "}
          <button type="button" onClick={feed.load}>
            Retry
          </button>
        </p>
      )}
      {(feed.offset > 0 || feed.hasMore) && (
        <span aria-live="polite">Page {Math.floor(feed.offset / 24) + 1}</span>
      )}
      {feed.offset > 0 && (
        <button type="button" onClick={() => feed.setOffset(feed.offset - 24)}>
          Previous
        </button>
      )}
      {feed.hasMore && (
        <button type="button" onClick={() => feed.setOffset(feed.offset + 24)}>
          Next
        </button>
      )}
    </div>
  );
}
