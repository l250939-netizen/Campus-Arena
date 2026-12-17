import { useEffect, useState } from "react";
import { useFeed } from "../../useFeed";
import Pager from "../../components/Pager";
function Decision({ actions, submit }) {
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  if (!choice)
    return (
      <div className="safe-actions">
        {actions.map((action) => (
          <button key={action} onClick={() => setChoice(action)}>
            {action}
          </button>
        ))}
      </div>
    );
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          await submit(choice, event.currentTarget.elements.reason.value);
          setChoice("");
        } finally {
          setBusy(false);
        }
      }}
    >
      {choice === "Remove" && (
        <p>
          This cancels the activity or permanently removes the review and closes
          the report.
        </p>
      )}
      <label>
        Reason for the audit log
        <input name="reason" required minLength={4} maxLength={200} />
      </label>
      <div className="safe-actions">
        <button disabled={busy}>Confirm {choice.toLowerCase()}</button>
        <button disabled={busy} type="button" onClick={() => setChoice("")}>
          Cancel
        </button>
      </div>
    </form>
  );
}
export default function Admin({ request, user }) {
  const [tab, setTab] = useState("Reports");
  const [query, setQuery] = useState("");
  const [stats, setStats] = useState({});
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const users = tab === "Accounts";
  const path =
    tab === "Feedback"
      ? "feedback"
      : users
        ? "users?q=" + encodeURIComponent(query)
        : tab === "Audit"
          ? "audit"
          : tab === "Closed"
            ? "reports?closed=yes"
            : "reports";
  const feed = useFeed(request, "safety/admin/" + path, true);
  useEffect(() => {
    const controller = new AbortController();
    request("/api/safety/admin", { signal: controller.signal })
      .then(setStats)
      .catch((err) => {
        if (!controller.signal.aborted) setMessage(err.message);
      });
    return () => controller.abort();
  }, [request, refresh]);
  async function decide(id, action, reason) {
    try {
      await request(
        "/api/safety/admin/" + (users ? "users" : "reports") + "/" + id,
        { method: "POST", body: JSON.stringify({ action, reason }) },
      );
      setMessage("Action recorded.");
      setRefresh((n) => n + 1);
      window.dispatchEvent(new Event("arena-safety-change"));
    } catch (err) {
      setMessage(err.message);
    }
  }
  return (
    <section className="account-panel admin">
      <h2>Campus moderation</h2>
      <p>
        {user.university} · {stats.members ?? "…"} accounts ·{" "}
        {stats.suspended ?? "…"} suspended · {stats.open ?? "…"} open reports
      </p>
      <div className="activity-tabs">
        {["Reports", "Accounts", "Closed", "Feedback", "Audit"].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t);
              setQuery("");
              setMessage("");
              feed.setOffset(0);
            }}
          >
            {t}
          </button>
        ))}
        <button
          onClick={() => {
            feed.load();
            setRefresh((n) => n + 1);
          }}
        >
          Refresh
        </button>
      </div>
      {users && (
        <form
          className="feed-search"
          key={query}
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(event.currentTarget.elements.lookup.value.trim());
          }}
        >
          <input
            name="lookup"
            aria-label="Account search"
            placeholder="Exact email or account ID"
            defaultValue={query}
          />
          <button>Find</button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
      <Pager feed={feed} />
      {feed.loading ? (
        <p>Loading…</p>
      ) : !feed.items.length && !feed.error ? (
        <p>No records here.</p>
      ) : (
        !feed.error &&
        feed.items.map((item) => (
          <article key={path + item._id}>
            {tab === "Feedback" ? (
              <>
                <h3>{item.rating} / 5</h3>
                <p>{item.comment}</p>
              </>
            ) : users ? (
              <>
                <h3>{item.fullName}</h3>
                <p>
                  {item.email} ·{" "}
                  {item.admin
                    ? "Administrator"
                    : item.suspended
                      ? "Suspended"
                      : item.emailVerified
                        ? "Verified"
                        : "Unverified"}
                </p>
                <small>{item._id}</small>
                {!item.admin && item._id !== user.id && (
                  <Decision
                    actions={[item.suspended ? "Reactivate" : "Suspend"]}
                    submit={(...args) => decide(item._id, ...args)}
                  />
                )}
              </>
            ) : tab === "Audit" ? (
              <>
                <h3>
                  {item.action} · {item.outcome}
                </h3>
                <p>{item.reason}</p>
                <small>
                  Actor {item.actor} · Subject {item.subject} · Record{" "}
                  {item.resource}
                </small>
              </>
            ) : (
              <>
                <h3>
                  {item.category} · {item.kind} · {item.status}
                </h3>
                <p>{item.snapshot}</p>
                <p>{item.details}</p>
                <small>
                  Report {item._id} · Reporter {item.actor} · Subject{" "}
                  {item.subject}
                </small>
                <div className="safe-actions">
                  <button
                    onClick={() => {
                      setQuery(item.subject);
                      setTab("Accounts");
                    }}
                  >
                    View account
                  </button>
                </div>
                {item.status === "Open" &&
                  (item.actor === user.id || item.subject === user.id ? (
                    <p>Another administrator must review this case.</p>
                  ) : (
                    <Decision
                      actions={[
                        "Resolve",
                        "Dismiss",
                        ...(["ride", "session", "review"].includes(item.kind)
                          ? ["Remove"]
                          : []),
                      ]}
                      submit={(...args) => decide(item._id, ...args)}
                    />
                  ))}
              </>
            )}
            {item.createdAt && (
              <p>{new Date(item.createdAt).toLocaleString()}</p>
            )}
          </article>
        ))
      )}
    </section>
  );
}
