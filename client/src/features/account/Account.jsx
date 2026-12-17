import Feedback from "./Feedback";
import { Blocks } from "../safety/Safety";
import { useState, useEffect } from "react";
import { useFeed } from "../../useFeed";
import Pager from "../../components/Pager";
import Notices from "../../components/Notices";
const date = (value) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function Profile({ request, user, update, deleted }) {
  const [name, setName] = useState(user.fullName);
  const [bio, setBio] = useState(user.bio || "");
  const [rating, setRating] = useState();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request("/api/account", { signal: controller.signal })
      .then((data) => setRating(data.rating))
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [request]);
  async function submit(event, remove = false) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const result = await request("/api/account", {
        method: remove ? "DELETE" : "PATCH",
        body: JSON.stringify(remove ? { password } : { fullName: name, bio }),
      });
      if (remove) {
        deleted();
        return;
      }
      update(result.user);
      setName(result.user.fullName);
      setBio(result.user.bio);
      setSuccess("Profile saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="identity">
        <span>{user.fullName.slice(0, 1).toUpperCase()}</span>
        <div>
          <h2>{user.fullName}</h2>
          <p>
            {user.email} · {user.university}
          </p>
        </div>
      </div>
      <p className="host-rating">
        {rating === undefined
          ? "Loading host rating…"
          : rating
            ? "★ " +
              rating.average.toFixed(1) +
              " / 5 · " +
              rating.count +
              " verified reviews"
            : "No host reviews yet"}
      </p>
      <p>
        Only attendees confirmed by the host can rate completed sessions. Your
        bio is private.
      </p>
      <form onSubmit={submit}>
        <label>
          Full name
          <input
            value={name}
            maxLength={100}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Bio
          <textarea
            rows={3}
            maxLength={200}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </label>
        <button disabled={busy}>Save profile</button>
      </form>
      <Notices error={error} success={success} />
      <details>
        <summary>Delete account</summary>
        <p>
          This permanently removes your profile, hosted sessions and rides,
          reviews, bookings and reports associated with your email. Other
          participants will lose access to activities you hosted.
        </p>
        <form onSubmit={(event) => submit(event, true)}>
          <label>
            Current password
            <input
              required
              name="password"
              type="password"
              autoComplete="current-password"
            />
          </label>
          <label>
            Type DELETE to confirm
            <input required pattern="DELETE" autoComplete="off" />
          </label>
          <button className="remove" disabled={busy}>
            Permanently delete account
          </button>
        </form>
      </details>
    </>
  );
}
function Activity({ request, notifications, inbox }) {
  const [tab, setTab] = useState("joined");
  const [error, setError] = useState("");
  const activity = useFeed(
    request,
    "account/activity?tab=" + tab,
    !notifications,
  );
  const feed = notifications ? inbox : activity;
  const reload = feed.load;
  async function mark() {
    try {
      setError("");
      await request("/api/account/read", {
        method: "POST",
        body: JSON.stringify({ through: feed.items[0].at }),
      });
      await reload();
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <>
      <h2>{notifications ? "Notifications" : "My activity"}</h2>
      <div className="activity-tabs">
        {notifications ? (
          <>
            {feed.items.some((item) => item.unread) && (
              <button onClick={mark}>Mark all as read</button>
            )}
            <button onClick={reload}>Refresh</button>
          </>
        ) : (
          Object.entries({
            joined: "Joined sessions",
            past: "Session history",
            rides: "Carpool history",
          }).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))
        )}
      </div>
      <Notices error={error || feed.error} />
      {feed.loading ? (
        <p>Loading…</p>
      ) : !feed.error && !feed.items.length ? (
        <p>
          {notifications
            ? "No updates yet."
            : tab === "joined"
              ? "Your upcoming and ongoing sessions will appear here."
              : "No past activities here yet."}
        </p>
      ) : (
        feed.items.map((item) => (
          <article className="activity-row" key={item.id || item._id}>
            <div>
              <h3>{item.title}</h3>
              <p>
                {item.message || item.role}
                {item.cancelled ? " · Cancelled" : ""}
                {tab === "joined" && item.location ? " · " + item.location : ""}
              </p>
            </div>
            <div>
              {item.unread && <strong>New</strong>}{" "}
              <time>{date(item.at || item.startTime)}</time>
            </div>
          </article>
        ))
      )}
      {!notifications && <Pager feed={{ ...feed, error: "" }} />}
    </>
  );
}
export default function Account(props) {
  return (
    <section className="account-panel">
      {props.view === "Profile" ? (
        <>
          <Profile {...props} />
          <Feedback request={props.request} />
          <Blocks request={props.request} />
        </>
      ) : (
        <Activity
          request={props.request}
          notifications={props.view === "Notifications"}
          inbox={props.inbox}
        />
      )}
    </section>
  );
}
