import { useState } from "react";
import { API_BASE_URL } from "../config";

const initialReport = {
  name: "",
  email: "",
  category: "Other",
  description: "",
};

function Support({ user }) {
  const [reportOpen, setReportOpen] = useState(false);
  const [report, setReport] = useState({
    ...initialReport,
    name: user?.fullName || "",
    email: user?.email || "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function updateReport(event) {
    const { name, value } = event.target;
    setReport((previous) => ({ ...previous, [name]: value }));
  }

  async function submitReport(event) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/support/bug-report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...report,
          pageUrl: window.location.pathname,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not submit the bug report.");
      }

      setMessage(data.message);
      setReport(initialReport);
    } catch (submissionError) {
      setError(submissionError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <footer className="support-footer">
        <div>
          <span className="brand">CampusArena.</span>
          <p>Need help or want to share feedback?</p>
        </div>
        <div className="support-links">
          <button
            type="button"
            onClick={() => {
              setReportOpen(true);
              setMessage("");
              setError("");
            }}
          >
            Report a bug
          </button>
        </div>
      </footer>

      {reportOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setReportOpen(false);
            }
          }}
        >
          <section
            className="support-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bug-report-title"
          >
            <div className="support-modal-header">
              <div>
                <p className="auth-eyebrow">SUPPORT</p>
                <h2 id="bug-report-title">Report a bug</h2>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setReportOpen(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form className="bug-report-form" onSubmit={submitReport}>
              <label>
                Name
                <input
                  type="text"
                  name="name"
                  value={report.name}
                  onChange={updateReport}
                  maxLength={100}
                  placeholder="Your name"
                />
              </label>

              <label>
                Email
                <input
                  type="email"
                  name="email"
                  value={report.email}
                  onChange={updateReport}
                  maxLength={254}
                  placeholder="you@example.com"
                  required
                />
              </label>

              <label>
                Category
                <select
                  name="category"
                  value={report.category}
                  onChange={updateReport}
                >
                  <option value="Account">Account</option>
                  <option value="Session">Session</option>
                  <option value="Carpool">Carpool</option>
                  <option value="Display">Display</option>
                  <option value="Other">Other</option>
                </select>
              </label>

              <label className="bug-description">
                What went wrong?
                <textarea
                  name="description"
                  value={report.description}
                  onChange={updateReport}
                  minLength={10}
                  maxLength={3000}
                  placeholder="Describe what happened and what you expected..."
                  required
                />
              </label>

              {message && <p className="success-message">{message}</p>}
              {error && <p className="error-message">{error}</p>}

              <div className="support-modal-actions">
                <button
                  type="button"
                  className="modal-secondary-button"
                  onClick={() => setReportOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="submit-button"
                  disabled={submitting}
                >
                  {submitting ? "Submitting..." : "Submit report"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

export default Support;
