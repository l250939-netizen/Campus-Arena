import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFeed } from "../../useFeed";
import Pager from "../../components/Pager";

const labels = {
  session: "host",
  ride: "driver",
  participant: "participant",
  rider: "passenger",
  review: "reviewer",
};
export function Safety({ request, kind, resource, member }) {
  const dialog = useRef(null);
  const [mode, setMode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  function open(next) {
    setMode(next);
    setError("");
    dialog.current.showModal();
  }
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const data = await request("/api/safety/" + mode, {
        method: "POST",
        body: JSON.stringify({
          kind,
          resource,
          member,
          details: form.get("details"),
          category: form.get("category"),
        }),
      });
      dialog.current?.close();
      setMode("");
      if (mode === "block")
        window.dispatchEvent(new Event("arena-safety-change"));
      else setMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="safety-links">
      <button type="button" onClick={() => open("report")}>
        Report {kind}
      </button>
      <button type="button" onClick={() => open("block")}>
        Block {labels[kind]}
      </button>
      {message && <span role="status">{message}</span>}
      {createPortal(
        <dialog
          className="safety-dialog"
          aria-label="Safety options"
          ref={dialog}
          onCancel={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <form onSubmit={submit} key={mode}>
            {mode === "report" ? (
              <>
                <h2>Report {kind}</h2>
                <p>
                  Campus moderators can see your account ID and the details
                  below. Reports are not monitored for emergencies.
                </p>
                <label>
                  Reason
                  <select name="category">
                    {[
                      "Harassment",
                      "Unsafe ride",
                      "Spam",
                      "Inappropriate content",
                      "Other",
                    ].map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
                <label>
                  What happened?
                  <textarea
                    name="details"
                    rows={4}
                    minLength={5}
                    maxLength={800}
                    required
                    placeholder="Leave out passwords, phone numbers and home addresses."
                  />
                </label>
              </>
            ) : (
              <>
                <h2>Block this {labels[kind]}?</h2>
                <p>
                  You will no longer see each other's listings or reviews. This
                  removes direct bookings, requests and participation in each
                  other's activities. You can unblock from Profile, but previous
                  bookings will stay removed.
                </p>
                <p>
                  Submit a report first if you want a moderator to investigate.
                </p>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="safe-actions">
              <button disabled={busy}>
                {mode === "report" ? "Send report" : "Confirm block"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => dialog.current.close()}
              >
                Cancel
              </button>
            </div>
          </form>
        </dialog>,
        document.body,
      )}
    </span>
  );
}
export function Blocks({ request }) {
  const feed = useFeed(request, "safety/blocks", true);
  const [error, setError] = useState("");
  async function unblock(id) {
    try {
      setError("");
      await request("/api/safety/blocks/" + id, { method: "DELETE" });
      window.dispatchEvent(new Event("arena-safety-change"));
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <details className="block-list">
      <summary>Blocked accounts</summary>
      {!feed.items.length && !feed.loading && !feed.error && (
        <p>No blocked accounts.</p>
      )}
      {feed.items.map((item) => (
        <div className="activity-row" key={item._id}>
          {item.label} · {new Date(item.createdAt).toLocaleDateString()}
          <button onClick={() => unblock(item._id)}>Unblock</button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      <Pager feed={feed} />
    </details>
  );
}
export function RideSafety() {
  return (
    <details className="ride-safety">
      <summary>Before you ride · Safety and emergency contacts</summary>
      <p>
        Meet in a busy public place. Confirm the driver, vehicle, route and fare
        before getting in. Email verification does not verify a licence or
        identity. Leave if details do not match.
      </p>
      <p>
        Share your trip with someone you trust. For urgent police help in
        Islamabad call <a href="tel:15">15</a> (
        <a
          href="https://ictadministration.gov.pk/islamabad-police/"
          target="_blank"
          rel="noreferrer"
        >
          Islamabad Police
        </a>
        ). In-app reports reach campus moderators.
      </p>
    </details>
  );
}
export function TripCopy({ ride }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        [
          ride.area,
          ride.journeyDate.slice(0, 10) + " " + ride.departureTime + " PKT",
          ride.transportType,
          ride.creator?.fullName,
          ride.startingLocation + " → " + ride.destination,
        ]
          .filter(Boolean)
          .join(" · "),
      );
      setMessage("Copied. Send only to someone you trust.");
    } catch {
      setMessage("Clipboard unavailable. Copy the trip details manually.");
    }
  }
  return (
    <span className="safety-links">
      <button type="button" onClick={copy}>
        Copy trip for a trusted contact
      </button>
      <span role="status">{message}</span>
    </span>
  );
}
