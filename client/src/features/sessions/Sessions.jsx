import { Safety } from "../safety/Safety";
import FeedSearch from "../../components/FeedSearch";
import { useReviews } from "../reviews/useReviews";
import { useFeed } from "../../useFeed";
import Pager from "../../components/Pager";
import { useState } from "react";
import { ended } from "./time";
import { SessionInfo, SessionCountdown } from "./SessionDetails";
const categories = [
  "Futsal",
  "Cricket",
  "Basketball",
  "Tennis",
  "Table Tennis",
  "Badminton",
  "Volleyball",
  "Cards",
  "FIFA",
  "Tekken",
  "Study Session",
];

const initialForm = {
  title: "",
  category: "Futsal",
  audience: "All",
  location: "",
  startTime: "",
  durationMinutes: 60,
  maxParticipants: 10,
  topic: "",
  department: "",
  batch: "",
};
export default function Sessions({
  user,
  authToken,
  view,
  now,
  request,
  navigate,
  setError,
  setSuccess,
}) {
  const {
    moreReviews,
    sessionReviews,
    reviewForms,
    setReviewForms,
    mySessionReviews,
    loadSessionReviews,
    loadMySessionReview,
    submitSessionReview,
  } = useReviews({ request, authToken, setError, setSuccess });
  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [editingSession, setEditingSession] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [sessionToCancel, setSessionToCancel] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [query, setQuery] = useState("");
  const active = view === "Sessions" && Boolean(authToken);
  const explore = useFeed(
    request,
    query ? "sessions?" + query : "sessions",
    active,
  );
  const hosted = useFeed(request, "sessions/my", active);
  const { items: sessions, loading, load: loadSessions } = explore;
  const {
    items: mySessions,
    loading: mySessionsLoading,
    error: mySessionsError,
    load: loadMySessions,
  } = hosted;
  async function markAttendance(session, participantId, attended) {
    try {
      await request("/api/sessions/" + session._id + "/attendance", {
        method: "POST",
        body: JSON.stringify({ participantId, attended }),
      });
      await hosted.load();
    } catch (err) {
      setError(err.message);
    }
  }
  function updateForm(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  async function createSession(event) {
    event.preventDefault();

    if (!authToken) {
      setError("Log in before creating a session.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSuccess("");

    try {
      const payload = {
        title: form.title.trim(),
        category: form.category,
        audience: form.audience,
        location: form.location.trim(),
        startTime: new Date(form.startTime).toISOString(),
        durationMinutes: Number(form.durationMinutes),
        maxParticipants: Number(form.maxParticipants),
      };

      if (form.category === "Study Session") {
        payload.studyDetails = {
          topic: form.topic.trim(),
          department: form.department.trim(),
          batch: form.batch.trim(),
        };
      }

      await request(`/api/sessions`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      navigate("Sessions");
      setSuccess("Session created successfully!");
      setForm(initialForm);
      // Entering Sessions refreshes both feeds.
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function joinSession(sessionId) {
    if (!authToken) {
      setError("Please log in to join a Session.");
      return;
    }

    setError("");
    setSuccess("");

    try {
      const data = await request(`/api/sessions/${sessionId}/join`, {
        method: "POST",
      });

      setSuccess(data.message);
      await loadSessions();
    } catch (err) {
      setError(err.message);
    }
  }

  const startEditSession = (session) => {
    const date = new Date(session.startTime);
    const localDateTime = new Date(
      date.getTime() - date.getTimezoneOffset() * 60000,
    )
      .toISOString()
      .slice(0, 16);

    setEditingSession(session);
    setEditForm({
      title: session.title || "",
      category: session.category || "Futsal",
      audience: session.audience || "All",
      location: session.location || "",
      startTime: localDateTime,
      durationMinutes: session.durationMinutes || 60,
      maxParticipants: session.maxParticipants || 2,
      topic: session.studyDetails?.topic || "",
      department: session.studyDetails?.department || "",
      batch: session.studyDetails?.batch || "",
    });

    setError("");
    setSuccess("");
  };

  const updateEditForm = (event) => {
    const { name, value } = event.target;

    setEditForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const saveEditedSession = async (event) => {
    event.preventDefault();

    if (!editingSession || !authToken) return;

    if (
      !editForm.title.trim() ||
      !editForm.location.trim() ||
      !editForm.startTime
    ) {
      setError("Please fill in the title, location, and date/time.");
      return;
    }

    const participantCount = 1 + (editingSession.participants?.length || 0);

    if (Number(editForm.maxParticipants) < participantCount) {
      setError(
        `The participant limit cannot be less than ${participantCount}.`,
      );
      return;
    }

    setSavingEdit(true);
    setError("");
    setSuccess("");

    try {
      const payload = {
        title: editForm.title.trim(),
        category: editForm.category,
        audience: editForm.audience,
        location: editForm.location.trim(),
        startTime: new Date(editForm.startTime).toISOString(),
        durationMinutes: Number(editForm.durationMinutes),
        maxParticipants: Number(editForm.maxParticipants),
        studyDetails:
          editForm.category === "Study Session"
            ? {
                topic: editForm.topic.trim(),
                department: editForm.department.trim(),
                batch: editForm.batch.trim(),
              }
            : {
                topic: "",
                department: "",
                batch: "",
              },
      };

      await request(`/api/sessions/${editingSession._id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      setEditingSession(null);
      setSuccess("Session updated successfully!");
      await loadSessions();
      await loadMySessions();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const cancelSession = async () => {
    if (!sessionToCancel || !authToken) return;

    try {
      setError("");
      setSuccess("");

      await request(`/api/sessions/${sessionToCancel._id}`, {
        method: "DELETE",
      });

      setSessionToCancel(null);
      setSuccess("Session cancelled successfully!");
      await loadSessions();
      await loadMySessions();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <>
      {" "}
      {view === "Create session" && (
        <section id="create" className="create-section">
          <h2>Create a Session</h2>
          <p>Bring people together around something you enjoy.</p>

          <form onSubmit={createSession} className="session-form">
            <label>
              Session title
              <input
                name="title"
                value={form.title}
                onChange={updateForm}
                placeholder="e.g. Friday Futsal"
                required
              />
            </label>

            <label>
              Category
              <select
                name="category"
                value={form.category}
                onChange={updateForm}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="audience-fieldset">
              <legend>Who can join?</legend>

              <div className="audience-buttons">
                {["All", "Girls only"].map((audience) => (
                  <button
                    key={audience}
                    type="button"
                    className={form.audience === audience ? "selected" : ""}
                    onClick={() =>
                      setForm((previous) => ({
                        ...previous,
                        audience,
                      }))
                    }
                    aria-pressed={form.audience === audience}
                  >
                    {audience}
                  </button>
                ))}
              </div>
            </fieldset>

            <label>
              Location
              <input
                name="location"
                value={form.location}
                onChange={updateForm}
                placeholder="e.g. Sports Ground"
                required
              />
            </label>

            <label>
              Date and time
              <input
                type="datetime-local"
                name="startTime"
                value={form.startTime}
                onChange={updateForm}
                required
              />
            </label>

            <label>
              Duration (minutes)
              <input
                type="number"
                name="durationMinutes"
                min="15"
                value={form.durationMinutes}
                onChange={updateForm}
                required
              />
            </label>

            <label>
              Maximum participants
              <input
                type="number"
                name="maxParticipants"
                min="2"
                value={form.maxParticipants}
                onChange={updateForm}
                required
              />
            </label>

            {form.category === "Study Session" && (
              <div className="study-fields">
                <h3>Study Session details</h3>

                <label>
                  Topic / note
                  <input
                    name="topic"
                    value={form.topic}
                    onChange={updateForm}
                    required
                  />
                </label>

                <label>
                  Department
                  <input
                    name="department"
                    value={form.department}
                    onChange={updateForm}
                    placeholder="e.g. Computer Science"
                    required
                  />
                </label>

                <label>
                  Batch
                  <input
                    name="batch"
                    value={form.batch}
                    onChange={updateForm}
                    placeholder="e.g. 2024"
                    required
                  />
                </label>
              </div>
            )}

            <button
              type="submit"
              className="submit-button"
              disabled={submitting}
            >
              {submitting ? "Creating..." : "Create Session →"}
            </button>
          </form>
        </section>
      )}
      {view === "Sessions" && (
        <div className="session-layout">
          <section className="explore-section">
            <h2>Explore Sessions</h2>
            <FeedSearch
              field="Search by session title"
              facet="category"
              options={categories}
              onSearch={setQuery}
            />
            {user && (
              <button
                type="button"
                onClick={() => {
                  explore.load();
                  hosted.load();
                }}
              >
                Refresh sessions
              </button>
            )}
            {user ? (
              <Pager feed={explore} />
            ) : (
              <p>Log in to see sessions and rides.</p>
            )}

            {loading && <p>Loading Sessions...</p>}

            {user && !loading && !explore.error && sessions.length === 0 && (
              <div className="empty-sessions">
                <h3>{query ? "No matching sessions" : "No sessions yet"}</h3>
                <p>
                  {query
                    ? "Try a different title or category."
                    : "Choose an activity and invite others to join."}
                </p>
                <button
                  type="button"
                  onClick={() => navigate("Create session")}
                >
                  Create a session →
                </button>
              </div>
            )}

            <div className="sessions-grid">
              {sessions.map((session) => (
                <article key={session._id} className="session-card">
                  <SessionInfo session={session} />
                  {!session.owner && (
                    <Safety
                      request={request}
                      kind="session"
                      resource={session._id}
                    />
                  )}
                  {session.hostRating && (
                    <p className="host-rating">
                      Host ★ {session.hostRating.average.toFixed(1)} ·{" "}
                      {session.hostRating.count} verified reviews
                    </p>
                  )}
                  <SessionCountdown session={session} now={now} />

                  {ended(session, now) && (session.owner || session.joined) && (
                    <>
                      <div className="session-reviews">
                        <h3>Session Reviews</h3>
                        <p>
                          Hosts must confirm attendance before participants can
                          review.
                        </p>
                        {moreReviews[session._id] && (
                          <button
                            type="button"
                            onClick={() =>
                              loadSessionReviews(
                                session._id,
                                sessionReviews[session._id].length,
                              )
                            }
                          >
                            More reviews
                          </button>
                        )}

                        {sessionReviews[session._id] === undefined ? (
                          <button
                            type="button"
                            onClick={() => loadSessionReviews(session._id)}
                          >
                            Load Reviews
                          </button>
                        ) : sessionReviews[session._id].length === 0 ? (
                          <p>
                            No reviews yet. Be the first to share your
                            experience!
                          </p>
                        ) : (
                          <div className="review-list">
                            {sessionReviews[session._id].map((review) => (
                              <div className="review-item" key={review._id}>
                                <strong>
                                  Verified attendee ·{" "}
                                  {new Date(
                                    review.createdAt,
                                  ).toLocaleDateString()}
                                </strong>
                                <p className="review-stars">
                                  {"★".repeat(review.rating)}
                                  {"☆".repeat(5 - review.rating)}
                                </p>
                                {review.comment && <p>{review.comment}</p>}
                                {!review.mine && (
                                  <Safety
                                    request={request}
                                    kind="review"
                                    resource={review._id}
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {authToken && (
                          <>
                            {mySessionReviews[session._id] === undefined ? (
                              <button
                                type="button"
                                onClick={() => loadMySessionReview(session._id)}
                              >
                                Check Review Eligibility
                              </button>
                            ) : mySessionReviews[session._id] ? (
                              <p className="review-status">
                                You have already reviewed this session.
                              </p>
                            ) : session.owner ? (
                              <p>Hosts cannot review their own sessions.</p>
                            ) : (
                              <form
                                className="review-form"
                                onSubmit={(event) =>
                                  submitSessionReview(event, session._id)
                                }
                              >
                                <label htmlFor={`rating-${session._id}`}>
                                  Your rating
                                </label>

                                <select
                                  id={`rating-${session._id}`}
                                  value={reviewForms[session._id]?.rating ?? 5}
                                  onChange={(event) =>
                                    setReviewForms((previous) => ({
                                      ...previous,
                                      [session._id]: {
                                        rating: Number(event.target.value),
                                        comment:
                                          previous[session._id]?.comment ?? "",
                                      },
                                    }))
                                  }
                                >
                                  <option value={5}>★★★★★ — Excellent</option>
                                  <option value={4}>★★★★☆ — Very good</option>
                                  <option value={3}>★★★☆☆ — Good</option>
                                  <option value={2}>★★☆☆☆ — Fair</option>
                                  <option value={1}>★☆☆☆☆ — Poor</option>
                                </select>

                                <label htmlFor={`comment-${session._id}`}>
                                  Feedback (optional)
                                </label>

                                <textarea
                                  id={`comment-${session._id}`}
                                  maxLength={500}
                                  rows={3}
                                  placeholder="How was your experience?"
                                  value={
                                    reviewForms[session._id]?.comment ?? ""
                                  }
                                  onChange={(event) =>
                                    setReviewForms((previous) => ({
                                      ...previous,
                                      [session._id]: {
                                        rating:
                                          previous[session._id]?.rating ?? 5,
                                        comment: event.target.value,
                                      },
                                    }))
                                  }
                                />

                                <button type="submit">Submit Review</button>
                              </form>
                            )}
                          </>
                        )}
                      </div>
                    </>
                  )}

                  {user && !session.owner && (
                    <button
                      type="button"
                      className="submit-button"
                      disabled={
                        session.joined ||
                        ended(session, now) ||
                        session.participantCount >= session.maxParticipants
                      }
                      onClick={() => joinSession(session._id)}
                    >
                      {session.joined
                        ? "Joined ✓"
                        : ended(session, now)
                          ? "Session ended"
                          : session.participantCount >= session.maxParticipants
                            ? "Session full"
                            : "Join Session →"}
                    </button>
                  )}

                  {session.category === "Study Session" &&
                    session.studyDetails && (
                      <div className="study-info">
                        <p>Topic: {session.studyDetails.topic}</p>
                        <p>
                          {session.studyDetails.department} ·{" "}
                          {session.studyDetails.batch}
                        </p>
                      </div>
                    )}
                </article>
              ))}
            </div>
          </section>
          <section className="explore-section hosted">
            <h2>My Sessions</h2>
            <Pager feed={hosted} />
            <p>Edit upcoming sessions or mark attendance after they end.</p>

            {mySessionsLoading && <p>Loading your Sessions...</p>}

            {mySessionsError && (
              <p className="error-message">{mySessionsError}</p>
            )}

            {!mySessionsLoading &&
              !mySessionsError &&
              mySessions.length === 0 && (
                <p>You haven't created any Sessions yet.</p>
              )}

            <div className="sessions-grid">
              {mySessions.map((session) => (
                <article key={session._id} className="session-card">
                  <SessionInfo session={session} />
                  {session.participants.length > 0 && (
                    <details>
                      <summary>Participant safety</summary>
                      {session.participants.map((person) => (
                        <div key={person._id}>
                          {person.fullName}
                          <Safety
                            request={request}
                            kind="participant"
                            resource={session._id}
                            member={person._id}
                          />
                        </div>
                      ))}
                    </details>
                  )}
                  {ended(session, now) && (
                    <fieldset>
                      <legend>Attendance</legend>
                      {session.participants.map((person) => (
                        <div key={person._id}>
                          {person.fullName}
                          {[true, false].map((value) => (
                            <button
                              key={String(value)}
                              type="button"
                              aria-pressed={session.attendance.some(
                                (entry) =>
                                  entry.user === person._id &&
                                  entry.present === value,
                              )}
                              onClick={() =>
                                markAttendance(session, person._id, value)
                              }
                            >
                              {value ? "Present" : "Absent"}
                            </button>
                          ))}
                        </div>
                      ))}
                    </fieldset>
                  )}
                  {now < Date.parse(session.startTime) && (
                    <div className="session-actions">
                      <button
                        type="button"
                        className="submit-button"
                        onClick={() => startEditSession(session)}
                      >
                        Edit session
                      </button>

                      <button
                        type="button"
                        className="cancel-button"
                        onClick={() => setSessionToCancel(session)}
                      >
                        Cancel session
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
      {editingSession && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingEdit) {
              setEditingSession(null);
              setError("");
            }
          }}
        >
          <section
            className="session-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-session-heading"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">MAKE IT YOURS</p>
                <h2 id="edit-session-heading">Edit Session</h2>
                <p>Update your campus plans.</p>
              </div>

              <button
                type="button"
                className="modal-close"
                aria-label="Close edit form"
                disabled={savingEdit}
                onClick={() => {
                  setEditingSession(null);
                  setError("");
                }}
              >
                ✕
              </button>
            </div>

            <form className="edit-session-form" onSubmit={saveEditedSession}>
              <label>
                Session title
                <input
                  name="title"
                  value={editForm.title}
                  onChange={updateEditForm}
                  placeholder="e.g. Friday Futsal"
                  required
                />
              </label>

              <label>
                Category
                <select
                  name="category"
                  value={editForm.category}
                  onChange={updateEditForm}
                  required
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>

              <fieldset className="edit-audience-fieldset">
                <legend>Who can join?</legend>
                <div className="edit-audience-options">
                  {["All", "Girls only"].map((audience) => (
                    <button
                      key={audience}
                      type="button"
                      className={
                        editForm.audience === audience ? "selected" : ""
                      }
                      onClick={() =>
                        setEditForm((previous) => ({
                          ...previous,
                          audience,
                        }))
                      }
                      aria-pressed={editForm.audience === audience}
                    >
                      {audience}
                    </button>
                  ))}
                </div>
              </fieldset>

              <label>
                Location
                <input
                  name="location"
                  value={editForm.location}
                  onChange={updateEditForm}
                  placeholder="e.g. Sports Ground"
                  required
                />
              </label>

              <label>
                Date and time
                <input
                  type="datetime-local"
                  name="startTime"
                  value={editForm.startTime}
                  onChange={updateEditForm}
                  required
                />
              </label>

              <div className="edit-form-row">
                <label>
                  Duration (minutes)
                  <input
                    type="number"
                    name="durationMinutes"
                    min="15"
                    value={editForm.durationMinutes}
                    onChange={updateEditForm}
                    required
                  />
                </label>

                <label>
                  Maximum participants
                  <input
                    type="number"
                    name="maxParticipants"
                    min="2"
                    value={editForm.maxParticipants}
                    onChange={updateEditForm}
                    required
                  />
                </label>
              </div>

              {editForm.category === "Study Session" && (
                <div className="edit-study-fields">
                  <h3>Study Session details</h3>

                  <label>
                    Topic / note
                    <input
                      name="topic"
                      value={editForm.topic}
                      onChange={updateEditForm}
                      required
                    />
                  </label>

                  <label>
                    Department
                    <input
                      name="department"
                      value={editForm.department}
                      onChange={updateEditForm}
                      required
                    />
                  </label>

                  <label>
                    Batch
                    <input
                      name="batch"
                      value={editForm.batch}
                      onChange={updateEditForm}
                      required
                    />
                  </label>
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="modal-secondary-button"
                  disabled={savingEdit}
                  onClick={() => {
                    setEditingSession(null);
                    setError("");
                  }}
                >
                  Discard
                </button>

                <button
                  type="submit"
                  className="submit-button"
                  disabled={savingEdit}
                >
                  {savingEdit ? "Saving..." : "Save Changes →"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {sessionToCancel && (
        <div className="modal-backdrop">
          <section
            className="session-modal cancel-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-session-heading"
          >
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PLEASE CONFIRM</p>
                <h2 id="cancel-session-heading">Cancel Session?</h2>
                <p>
                  Are you sure you want to cancel{" "}
                  <strong>{sessionToCancel.title}</strong>? This action cannot
                  be undone.
                </p>
              </div>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="modal-secondary-button"
                onClick={() => setSessionToCancel(null)}
              >
                Keep Session
              </button>

              <button
                type="button"
                className="cancel-button"
                onClick={cancelSession}
              >
                Yes, Cancel Session
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
