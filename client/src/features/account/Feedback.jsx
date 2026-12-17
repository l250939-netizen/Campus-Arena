import { useState } from "react";
export default function Feedback({ request }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const data = await request("/api/account/feedback", {
        method: "POST",
        body: JSON.stringify({
          rating: Number(fields.get("rating")),
          comment: fields.get("comment"),
        }),
      });
      form.reset();
      setMessage(data.message);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="block-list">
      <summary>Share feedback</summary>
      <form onSubmit={submit}>
        <label>
          How was your experience?
          <select required name="rating" defaultValue="">
            <option value="" disabled>
              Choose a rating
            </option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={r}>
                {r} / 5
              </option>
            ))}
          </select>
        </label>
        <label>
          What worked well or needs improvement?
          <textarea required name="comment" rows={4} maxLength={1000} />
        </label>
        <p>
          Your campus administrators can read this feedback. Leave out private
          details.
        </p>
        <button disabled={busy}>Send feedback</button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
