import { useFeed } from "./useFeed";
import Auth from "./components/Auth";
import Support from "./components/Support";
import { useCallback, useEffect, useState } from "react";
import { API_BASE_URL } from "./config";
import "./App.css";
import "./Arena.css";

// Rewards are paused on main. Restore from the feature/rewards branch.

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

const defaultCarpoolForm = {
  area: "",
  journeyType: "From Uni",
  startingLocation: "",
  destination: "",
  stops: "",
  journeyDate: "",
  departureTime: "",
  transportType: "Car",
  seatsAvailable: "",
  fareType: "Set Fare",
  fareAmount: "",
  notes: "",
  passengerPreference: "Anyone",
};

function Pager({ feed }) {
  return (
    <div className="feed-nav">
      {feed.error && <p role="alert">{feed.error}</p>}
      {feed.offset > 0 && (
        <button type="button" onClick={() => feed.setOffset(feed.offset - 24)}>
          Previous
        </button>
      )}
      {feed.items.length === 24 && (
        <button type="button" onClick={() => feed.setOffset(feed.offset + 24)}>
          Next
        </button>
      )}
    </div>
  );
}
function ended(session, now) {
  return now >= Date.parse(session.startTime) + session.durationMinutes * 60000;
}
const when = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function SessionInfo({ session }) {
  const count = session.participantCount ?? 1 + session.participants.length;
  return (
    <>
      <div className="session-meta">
        <span className="category-pill">{session.category}</span>
        <span>
          {session.audience === "All" ? "Open to all" : session.audience}
        </span>
      </div>
      <h3>{session.title}</h3>
      <p className="detail">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M7 3v4m10-4v4M3 10h18" />
        </svg>
        <time dateTime={session.startTime}>
          {when.format(new Date(session.startTime))}
        </time>
      </p>
      <p className="detail">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        {session.location || "Location shared after joining"}
      </p>
      <p className="detail">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v6l4 2" />
        </svg>
        {session.durationMinutes} min · {count} / {session.maxParticipants}{" "}
        participants
      </p>
    </>
  );
}

function SessionCountdown({ session, now }) {
  const startTime = new Date(session.startTime).getTime();
  const endTime = startTime + Number(session.durationMinutes) * 60 * 1000;

  function formatTime(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));

    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const clock = [
      String(hours).padStart(2, "0"),
      String(minutes).padStart(2, "0"),
      String(seconds).padStart(2, "0"),
    ].join(":");

    return days > 0 ? `${days}d ${clock}` : clock;
  }

  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) {
    return <p className="session-countdown">Time unavailable</p>;
  }

  if (now < startTime) {
    return (
      <p className="session-countdown upcoming">
        Starts in: {formatTime(startTime - now)}
      </p>
    );
  }

  if (now < endTime) {
    return (
      <p className="session-countdown in-progress">
        In progress · Ends in: {formatTime(endTime - now)}
      </p>
    );
  }

  return <p className="session-countdown completed">Session completed</p>;
}

function App() {
  const [account, setAccount] = useState(null);
  const [notice, setNotice] = useState("");
  const signOut = useCallback((token, message) => {
    setAccount((previous) => (previous?.token === token ? null : previous));
    setNotice(message);
  }, []);
  return (
    <>
      {!account && notice && <p role="status">{notice}</p>}
      <Arena
        key={account?.token || "guest"}
        user={account?.user}
        authToken={account?.token}
        handleLogin={(user, token) => {
          setNotice("");
          setAccount({ user, token });
        }}
        signOut={signOut}
      />
    </>
  );
}

function Arena({ user, authToken, handleLogin, signOut }) {
  const [view, setView] = useState("Sessions");
  const [offer, setOffer] = useState(false);
  function navigate(next) {
    setView(next);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const request = useCallback(
    async (url, options = {}) => {
      const response = await window.fetch(url, {
        ...options,
        headers: { ...options.headers, Authorization: "Bearer " + authToken },
      });
      if (response.status === 401)
        signOut(authToken, "Your session expired. Please log in again.");
      return response;
    },
    [authToken, signOut],
  );
  useEffect(() => {
    if (!authToken) return;
    const timeout = setTimeout(
      () => signOut(authToken, "Your session expired. Please log in again."),
      3600000,
    );
    return () => clearTimeout(timeout);
  }, [authToken, signOut]);

  const [moreReviews, setMoreReviews] = useState({});
  const [sessionReviews, setSessionReviews] = useState({});
  const [reviewForms, setReviewForms] = useState({});

  const [mySessionReviews, setMySessionReviews] = useState({});

  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [editingSession, setEditingSession] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [sessionToCancel, setSessionToCancel] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [carpoolForm, setCarpoolForm] = useState(defaultCarpoolForm);
  const [carpoolJourney, setCarpoolJourney] = useState("From Uni");

  const [carpoolSubmitting, setCarpoolSubmitting] = useState(false);
  const [carpoolError, setCarpoolError] = useState("");
  const [carpoolSuccess, setCarpoolSuccess] = useState("");
  const [editingCarpool, setEditingCarpool] = useState(null);

  const explore = useFeed(request, "sessions", authToken);
  const hosted = useFeed(request, "sessions/my", authToken);
  const trips = useFeed(
    request,
    "carpools?journeyType=" + encodeURIComponent(carpoolJourney),
    authToken,
  );
  const driving = useFeed(request, "carpools/my", authToken);
  const riding = useFeed(request, "carpools/bookings", authToken);
  const reloadBookings = riding.load;
  const reloadDriving = driving.load;
  useEffect(() => {
    if (!authToken) return;
    const refresh = () => {
      if (!document.hidden) {
        reloadBookings();
        reloadDriving();
      }
    };
    const interval = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [authToken, reloadBookings, reloadDriving]);
  const { items: sessions, loading, load: loadSessions } = explore;
  const {
    items: mySessions,
    loading: mySessionsLoading,
    error: mySessionsError,
    load: loadMySessions,
  } = hosted;
  const {
    items: carpools,
    loading: carpoolLoading,
    load: loadCarpools,
  } = trips;
  const { items: myCarpools } = driving;
  const loadMyCarpools = () => Promise.all([driving.load(), riding.load()]);

  async function handleLogout() {
    let message = "Signed out.";
    try {
      const response = await request(API_BASE_URL + "/api/auth/logout", {
        method: "POST",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw Error();
    } catch {
      message = "Signed out locally. Other sessions may still be active.";
    }
    signOut(authToken, message);
  }
  async function markAttendance(session, participantId, attended) {
    try {
      const response = await request(
        API_BASE_URL + "/api/sessions/" + session._id + "/attendance",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participantId, attended }),
        },
      );
      if (!response.ok) throw Error((await response.json()).message);
      await hosted.load();
    } catch (err) {
      setError(err.message);
    }
  }
  async function withdraw(id) {
    try {
      const response = await request(
        API_BASE_URL + "/api/carpools/" + id + "/request",
        { method: "DELETE" },
      );
      if (!response.ok) throw Error((await response.json()).message);
      await Promise.all([riding.load(), trips.load()]);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  async function loadSessionReviews(sessionId, offset = 0) {
    try {
      const response = await request(
        `${API_BASE_URL}/api/reviews/session/${sessionId}?offset=${offset}`,
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not load reviews.");
      }

      setMoreReviews((previous) => ({
        ...previous,
        [sessionId]: data.length === 24,
      }));
      setSessionReviews((previous) => ({
        ...previous,
        [sessionId]: offset ? [...previous[sessionId], ...data] : data,
      }));
    } catch (error) {
      setError(error.message);
    }
  }

  async function loadMySessionReview(sessionId) {
    if (!authToken) return;

    try {
      const response = await request(
        `${API_BASE_URL}/api/reviews/session/${sessionId}/mine`,
        {
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not load your review.");
      }

      setMySessionReviews((previous) => ({
        ...previous,
        [sessionId]: data.review,
      }));
    } catch (error) {
      setError(error.message);
    }
  }

  async function submitSessionReview(event, sessionId) {
    event.preventDefault();

    if (!authToken) {
      setError("Please log in to submit a review.");
      return;
    }

    const reviewForm = reviewForms[sessionId] || {
      rating: 5,
      comment: "",
    };

    try {
      const response = await request(
        `${API_BASE_URL}/api/reviews/session/${sessionId}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            rating: Number(reviewForm.rating),
            comment: reviewForm.comment,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not submit review.");
      }

      setSuccess("Review submitted successfully!");

      setReviewForms((previous) => ({
        ...previous,
        [sessionId]: { rating: 5, comment: "" },
      }));

      await loadSessionReviews(sessionId);
      await loadMySessionReview(sessionId);
    } catch (error) {
      setError(error.message);
    }
  }

  function updateForm(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function updateCarpoolForm(event) {
    const { name, value } = event.target;

    setCarpoolForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  async function createCarpool(event) {
    event.preventDefault();

    if (!authToken) {
      setCarpoolError("Please log in to create a carpool.");
      return;
    }

    const safeStops = carpoolForm.stops
      .split(",")
      .map((stop) => stop.trim())
      .filter(Boolean);

    const payload = {
      journeyType: carpoolJourney,
      area: carpoolForm.area,
      startingLocation: carpoolForm.startingLocation.trim(),
      destination:
        carpoolJourney === "From Uni"
          ? carpoolForm.destination.trim() || "FAST Islamabad Campus"
          : "FAST Islamabad Campus",
      stops: safeStops,
      journeyDate: carpoolForm.journeyDate,
      departureTime: carpoolForm.departureTime,
      transportType: carpoolForm.transportType,
      seatsAvailable:
        carpoolForm.transportType === "Car"
          ? Number(carpoolForm.seatsAvailable || 0)
          : 0,
      fareType: carpoolForm.fareType,
      fareAmount:
        carpoolForm.fareType === "Set Fare"
          ? Number(carpoolForm.fareAmount || 0)
          : 0,
      notes: carpoolForm.notes.trim(),
      passengerPreference: carpoolForm.passengerPreference,
    };

    if (
      !payload.startingLocation ||
      !payload.destination ||
      !payload.journeyDate ||
      !payload.departureTime
    ) {
      setCarpoolError("Please fill in the required carpool fields.");
      return;
    }

    if (payload.transportType === "Car" && payload.seatsAvailable < 1) {
      setCarpoolError("Carpool seats are required when choosing Car.");
      return;
    }

    if (payload.fareType === "Set Fare" && payload.fareAmount <= 0) {
      setCarpoolError("Set a valid fare amount.");
      return;
    }

    setCarpoolSubmitting(true);
    setCarpoolError("");
    setCarpoolSuccess("");

    try {
      const response = await request(`${API_BASE_URL}/api/carpools`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to create carpool.");
      }

      setOffer(false);
      setCarpoolSuccess("Carpool published successfully.");
      setCarpoolForm({ ...defaultCarpoolForm, journeyType: carpoolJourney });
      await loadCarpools();
      await loadMyCarpools(authToken);
    } catch (err) {
      setCarpoolError(err.message);
    } finally {
      setCarpoolSubmitting(false);
    }
  }

  async function requestCarpoolJoin(carpoolId) {
    if (!authToken) {
      setCarpoolError("Please log in to request a carpool.");
      return;
    }

    try {
      const response = await request(
        `${API_BASE_URL}/api/carpools/${carpoolId}/request`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Could not request to join this carpool.",
        );
      }

      setCarpoolSuccess(data.message || "Join request sent successfully.");
      await loadCarpools();
      await loadMyCarpools(authToken);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  async function decideCarpoolRequest(carpoolId, requestId, status) {
    try {
      const response = await request(
        `${API_BASE_URL}/api/carpools/${carpoolId}/requests/${requestId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ status }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not update request.");
      }

      setCarpoolSuccess(data.message || "Request updated.");
      await loadCarpools();
      await loadMyCarpools(authToken);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  async function cancelCarpool(carpoolId) {
    if (!authToken) return;

    try {
      const response = await request(
        `${API_BASE_URL}/api/carpools/${carpoolId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not cancel carpool.");
      }

      setCarpoolSuccess(data.message || "Carpool cancelled.");
      await loadCarpools();
      await loadMyCarpools(authToken);
    } catch (err) {
      setCarpoolError(err.message);
    }
  }

  function startEditCarpool(carpool) {
    setEditingCarpool(carpool);
    setCarpoolForm({
      journeyType: carpool.journeyType,
      area: carpool.area || "",
      startingLocation: carpool.startingLocation || "",
      destination: carpool.destination || "",
      stops: (carpool.stops || []).join(", "),
      journeyDate: carpool.journeyDate
        ? new Date(carpool.journeyDate).toISOString().slice(0, 10)
        : "",
      departureTime: carpool.departureTime || "",
      transportType: carpool.transportType || "Car",
      seatsAvailable: carpool.seatsAvailable || "",
      fareType: carpool.fareType || "Set Fare",
      fareAmount: carpool.fareAmount || "",
      notes: carpool.notes || "",
      passengerPreference: carpool.passengerPreference || "Anyone",
    });
    setCarpoolJourney(carpool.journeyType);
  }

  async function saveEditedCarpool(event) {
    event.preventDefault();

    if (!editingCarpool || !authToken) return;

    const updatedPayload = {
      journeyType: carpoolForm.journeyType,
      area: carpoolForm.area,
      startingLocation: carpoolForm.startingLocation.trim(),
      destination:
        carpoolForm.journeyType === "From Uni"
          ? carpoolForm.destination.trim() || "FAST Islamabad Campus"
          : "FAST Islamabad Campus",
      stops: carpoolForm.stops
        .split(",")
        .map((stop) => stop.trim())
        .filter(Boolean),
      journeyDate: carpoolForm.journeyDate,
      departureTime: carpoolForm.departureTime,
      transportType: carpoolForm.transportType,
      seatsAvailable: Number(carpoolForm.seatsAvailable || 0),
      fareType: carpoolForm.fareType,
      fareAmount: Number(carpoolForm.fareAmount || 0),
      notes: carpoolForm.notes.trim(),
      passengerPreference: carpoolForm.passengerPreference,
    };

    try {
      const response = await request(
        `${API_BASE_URL}/api/carpools/${editingCarpool._id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(updatedPayload),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to update carpool.");
      }

      setEditingCarpool(null);
      setCarpoolSuccess("Carpool updated successfully.");
      await loadCarpools();
      await loadMyCarpools(authToken);
    } catch (err) {
      setCarpoolError(err.message);
    }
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

      const response = await request(`${API_BASE_URL}/api/sessions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.message);
      }

      navigate("Sessions");
      setSuccess("Session created successfully!");
      setForm(initialForm);
      await loadSessions();

      await loadMySessions(authToken);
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
      const response = await request(
        `${API_BASE_URL}/api/sessions/${sessionId}/join`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to join Session.");
      }

      setSuccess(data.message);
      await loadSessions();
      await loadMySessions(authToken);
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

      const response = await request(
        `${API_BASE_URL}/api/sessions/${editingSession._id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(payload),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to update Session.");
      }

      setEditingSession(null);
      setSuccess("Session updated successfully!");
      await loadSessions();
      await loadMySessions(authToken);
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

      const response = await request(
        `${API_BASE_URL}/api/sessions/${sessionToCancel._id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to cancel Session.");
      }

      setSessionToCancel(null);
      setSuccess("Session cancelled successfully!");
      await loadSessions();
      await loadMySessions(authToken);
    } catch (err) {
      setError(err.message);
    }
  };

  /*
  const finalizeRewards = async (sessionId) => {
    if (!REWARDS_ENABLED || !authToken) return;

    setFinalizingRewards((previous) => ({ ...previous, [sessionId]: true }));
    setError("");
    setSuccess("");

    try {
      const response = await request(
        `${API_BASE_URL}/api/rewards/session/${sessionId}/claim`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not finalize rewards.");
      }

      setSuccess(data.message || "Rewards finalized successfully!");
      await loadSessions();
      await loadMySessions(authToken);
      await loadProfile(authToken);
      await loadLeaderboard(authToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setFinalizingRewards((previous) => ({ ...previous, [sessionId]: false }));
    }
  };
  */

  return (
    <main className={user ? "workspace" : "entry"}>
      <header className="site-header">
        <span className="brand">
          <svg width="40" height="38" viewBox="0 0 40 38" aria-hidden="true">
            <path
              fill="currentColor"
              d="M0 32 16 5h9L9 32zm13 0L27 9l5 8-9 15zm14 0 7-12 6 12z"
            />
          </svg>
          CampusArena
        </span>
        <span className="header-tag">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          FAST Islamabad
        </span>
      </header>
      <div className={user ? "member" : "entry-layout"}>
        {!user && (
          <section className="hero">
            <h1>
              Find your people.
              <br />
              Start a session.
            </h1>
            <p>Join a game, set up a study group or share a ride to campus.</p>
          </section>
        )}
        <Auth user={user} onLogin={handleLogin} onLogout={handleLogout} />
      </div>
      {user && (
        <>
          <nav aria-label="Campus activities" className="activity-nav">
            {["Sessions", "Carpools", "Create session"].map((tab) => (
              <button
                type="button"
                key={tab}
                aria-current={view === tab ? "page" : undefined}
                onClick={() => navigate(tab)}
              >
                {tab === "Create session" ? "+ Create session" : tab}
              </button>
            ))}
          </nav>
          {success && (
            <p role="status" className="success-message">
              {success}
            </p>
          )}
          {error && (
            <p role="alert" className="error-message">
              {error}
            </p>
          )}
          {view === "Carpools" && (
            <section className="carpool-section">
              <div className="carpool-header">
                <div>
                  <h2>Campus carpools</h2>
                </div>

                <div className="journey-tabs">
                  {["From Uni", "To Uni"].map((journey) => (
                    <button
                      key={journey}
                      type="button"
                      className={carpoolJourney === journey ? "active" : ""}
                      onClick={() => {
                        trips.setOffset(0);
                        setCarpoolJourney(journey);
                        setCarpoolForm((previous) => ({
                          ...previous,
                          journeyType: journey,
                          destination:
                            journey === "To Uni"
                              ? "FAST Islamabad Campus"
                              : previous.destination || "",
                        }));
                      }}
                    >
                      {journey}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="offer"
                aria-expanded={offer}
                onClick={() => setOffer(!offer)}
              >
                {offer ? "Close ride form" : "+ Offer a ride"}
              </button>
              {carpoolSuccess && (
                <p role="status" className="success-message">
                  {carpoolSuccess}
                </p>
              )}
              {carpoolError && (
                <p role="alert" className="error-message">
                  {carpoolError}
                </p>
              )}
              <div className="carpool-layout">
                {offer && (
                  <form className="carpool-form" onSubmit={createCarpool}>
                    <label>
                      General area visible to members
                      <input
                        name="area"
                        value={carpoolForm.area}
                        onChange={updateCarpoolForm}
                        placeholder="Sector or neighbourhood only"
                        maxLength={60}
                        required
                      />
                    </label>
                    <p>
                      Exact stops are shared after approval. Times are in
                      Islamabad. Bikes take one passenger and shared InDrive
                      rides take three.
                    </p>
                    <div className="carpool-form-row">
                      <label>
                        Starting location
                        <input
                          type="text"
                          name="startingLocation"
                          value={carpoolForm.startingLocation}
                          onChange={updateCarpoolForm}
                          placeholder={
                            carpoolJourney === "From Uni"
                              ? "Main Gate, Library, Sports Complex"
                              : "Hostel, Sector, Landmark"
                          }
                          required
                        />
                      </label>

                      <label>
                        Destination
                        <input
                          type="text"
                          name="destination"
                          value={
                            carpoolJourney === "To Uni"
                              ? "FAST Islamabad Campus"
                              : carpoolForm.destination
                          }
                          onChange={updateCarpoolForm}
                          placeholder="Where are you heading?"
                          readOnly={carpoolJourney === "To Uni"}
                          required
                        />
                      </label>
                    </div>

                    <div className="carpool-form-row">
                      <label>
                        Stops (optional)
                        <input
                          type="text"
                          name="stops"
                          value={carpoolForm.stops}
                          onChange={updateCarpoolForm}
                          placeholder="Comma separated stops"
                        />
                      </label>

                      <label>
                        Journey date
                        <input
                          type="date"
                          name="journeyDate"
                          value={carpoolForm.journeyDate}
                          onChange={updateCarpoolForm}
                          required
                        />
                      </label>
                    </div>

                    <div className="carpool-form-row">
                      <label>
                        Departure time
                        <input
                          type="time"
                          name="departureTime"
                          value={carpoolForm.departureTime}
                          onChange={updateCarpoolForm}
                          required
                        />
                      </label>

                      <label>
                        Transport type
                        <select
                          name="transportType"
                          value={carpoolForm.transportType}
                          onChange={updateCarpoolForm}
                        >
                          <option value="Bike">Bike</option>
                          <option value="Car">Car</option>
                          <option value="Split InDrive">Split InDrive</option>
                        </select>
                      </label>
                    </div>

                    {carpoolForm.transportType === "Car" && (
                      <label>
                        Seats available
                        <input
                          type="number"
                          name="seatsAvailable"
                          min="1"
                          value={carpoolForm.seatsAvailable}
                          onChange={updateCarpoolForm}
                          required
                        />
                      </label>
                    )}

                    <div className="carpool-form-row">
                      <label>
                        Fare option
                        <select
                          name="fareType"
                          value={carpoolForm.fareType}
                          onChange={updateCarpoolForm}
                        >
                          <option value="Set Fare">Set Fare</option>
                          <option value="Decide in Person">
                            Decide in Person
                          </option>
                        </select>
                      </label>

                      {carpoolForm.fareType === "Set Fare" && (
                        <label>
                          Fare amount (PKR)
                          <input
                            type="number"
                            name="fareAmount"
                            min="0"
                            value={carpoolForm.fareAmount}
                            onChange={updateCarpoolForm}
                            placeholder="250"
                            required
                          />
                        </label>
                      )}
                    </div>

                    <div className="carpool-form-row">
                      <label>
                        Passenger preference
                        <select
                          name="passengerPreference"
                          value={carpoolForm.passengerPreference}
                          onChange={updateCarpoolForm}
                        >
                          <option value="Anyone">Anyone</option>
                          <option value="Girls Only">Girls Only</option>
                        </select>
                      </label>
                    </div>

                    <label>
                      Additional notes
                      <textarea
                        name="notes"
                        value={carpoolForm.notes}
                        onChange={updateCarpoolForm}
                        placeholder="Pickup instructions, luggage info, route notes, etc."
                      />
                    </label>

                    <button
                      type="submit"
                      className="submit-button"
                      disabled={carpoolSubmitting}
                    >
                      {carpoolSubmitting ? "Publishing..." : "Create Carpool →"}
                    </button>
                  </form>
                )}

                <div className="carpool-list-panel">
                  <h3>{carpoolJourney} carpools</h3>
                  {user && <Pager feed={trips} />}

                  {carpoolLoading && <p>Loading carpools...</p>}

                  {user && !carpoolLoading && carpools.length === 0 && (
                    <p className="empty-state">
                      No carpools available yet. Publish the first one for this
                      route.
                    </p>
                  )}

                  <div className="carpool-grid">
                    {carpools.map((carpool) => {
                      const isCreator = carpool.owner;
                      const ownedCarpool = myCarpools.find(
                        (item) => item._id === carpool._id,
                      );
                      const pendingRequests = (
                        ownedCarpool?.requests || []
                      ).filter((request) => request.status === "pending");
                      const seatStatus =
                        carpool.approvedSeatCount +
                        " / " +
                        carpool.seatsAvailable +
                        " seats taken";

                      return (
                        <article key={carpool._id} className="carpool-card">
                          <div className="carpool-card-top">
                            <span className="category-pill">
                              {carpool.journeyType}
                            </span>
                            <span className="audience-pill">
                              {carpool.transportType}
                            </span>
                          </div>

                          <p>{carpool.area || "Campus route"}</p>
                          {carpool.startingLocation && (
                            <p>
                              <strong>From:</strong> {carpool.startingLocation}
                            </p>
                          )}
                          {carpool.destination && (
                            <p>
                              <strong>To:</strong> {carpool.destination}
                            </p>
                          )}
                          {carpool.stops && carpool.stops.length > 0 && (
                            <p>
                              <strong>Stops:</strong>{" "}
                              {carpool.stops.join(" • ")}
                            </p>
                          )}
                          <p>
                            <strong>Date:</strong>{" "}
                            {carpool.journeyDate.slice(0, 10)}
                          </p>
                          <p>
                            <strong>Time:</strong> {carpool.departureTime}
                          </p>
                          <p>
                            <strong>Fare:</strong>{" "}
                            {carpool.fareType === "Set Fare"
                              ? `PKR ${carpool.fareAmount}`
                              : "Decide in Person"}
                          </p>
                          <p>
                            <strong>Preference:</strong>{" "}
                            {carpool.passengerPreference}
                          </p>
                          <p>
                            <strong>Seats:</strong> {seatStatus}
                          </p>
                          {carpool.notes && (
                            <p>
                              <strong>Notes:</strong> {carpool.notes}
                            </p>
                          )}
                          <p>
                            <strong>Driver:</strong>{" "}
                            {carpool.creator?.fullName ||
                              "Shared after approval"}
                          </p>

                          {isCreator && pendingRequests.length > 0 && (
                            <div className="carpool-request-list">
                              {pendingRequests.map((request) => (
                                <div
                                  key={request._id}
                                  className="carpool-request-item"
                                >
                                  <span>
                                    {request.user?.fullName || "Student"}
                                  </span>
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        decideCarpoolRequest(
                                          carpool._id,
                                          request._id,
                                          "approved",
                                        )
                                      }
                                    >
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      className="cancel-button"
                                      onClick={() =>
                                        decideCarpoolRequest(
                                          carpool._id,
                                          request._id,
                                          "rejected",
                                        )
                                      }
                                    >
                                      Reject
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {carpool.requestStatus && (
                            <p>Request {carpool.requestStatus}</p>
                          )}
                          {!isCreator &&
                            !carpool.requestStatus &&
                            Date.parse(carpool.departureAt) > now && (
                              <button
                                type="button"
                                className="submit-button"
                                onClick={() => requestCarpoolJoin(carpool._id)}
                                disabled={
                                  carpool.approvedSeatCount >=
                                  carpool.seatsAvailable
                                }
                              >
                                {carpool.approvedSeatCount >=
                                carpool.seatsAvailable
                                  ? "Full"
                                  : "Request to join →"}
                              </button>
                            )}

                          {isCreator && (
                            <div className="carpool-actions">
                              <button
                                type="button"
                                className="secondary-action"
                                onClick={() => startEditCarpool(carpool)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="cancel-button"
                                onClick={() => cancelCarpool(carpool._id)}
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              </div>

              {user && (
                <section className="my-carpools">
                  <h3>Your ride requests</h3>
                  <p role="status">
                    {
                      riding.items.filter((ride) => ride.status === "Cancelled")
                        .length
                    }{" "}
                    cancelled rides on this page
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      loadMyCarpools();
                      trips.load();
                    }}
                  >
                    Refresh rides
                  </button>
                  <Pager feed={riding} />
                  {riding.items.map((ride) => (
                    <article className="carpool-card" key={ride._id}>
                      <p>
                        {ride.area} · {ride.journeyType} ·{" "}
                        {ride.journeyDate.slice(0, 10)} {ride.departureTime} PKT
                      </p>
                      <strong>
                        {ride.status === "Cancelled"
                          ? "Cancelled by driver"
                          : ride.requestStatus}
                      </strong>
                      {ride.startingLocation && (
                        <p>
                          {ride.creator?.fullName} · {ride.startingLocation} →{" "}
                          {ride.destination} · {ride.notes}
                        </p>
                      )}
                      {ride.status !== "Cancelled" &&
                        Date.parse(ride.departureAt) > now && (
                          <button
                            type="button"
                            onClick={() => withdraw(ride._id)}
                          >
                            Withdraw request
                          </button>
                        )}
                    </article>
                  ))}
                </section>
              )}
              {user && (
                <div className="my-carpools">
                  <h3>Your carpools</h3>
                  <Pager feed={driving} />
                  <div className="carpool-grid">
                    {myCarpools.map((carpool) => (
                      <article key={carpool._id} className="carpool-card mini">
                        <span className="category-pill">
                          {carpool.journeyType}
                        </span>
                        <p>
                          {carpool.startingLocation} → {carpool.destination}
                        </p>
                        <p>
                          {carpool.journeyDate.slice(0, 10)} ·{" "}
                          {carpool.departureTime}
                        </p>
                        <p>
                          {carpool.transportType} ·{" "}
                          {carpool.passengerPreference}
                        </p>
                        <p>{carpool.status}</p>
                        {carpool.requests.map((entry) => (
                          <p key={entry._id}>
                            {entry.user?.fullName} · {entry.status}
                            {entry.status === "pending" &&
                              carpool.status !== "Cancelled" &&
                              Date.parse(carpool.departureAt) > now && (
                                <>
                                  <button
                                    onClick={() =>
                                      decideCarpoolRequest(
                                        carpool._id,
                                        entry._id,
                                        "approved",
                                      )
                                    }
                                  >
                                    Accept
                                  </button>
                                  <button
                                    onClick={() =>
                                      decideCarpoolRequest(
                                        carpool._id,
                                        entry._id,
                                        "rejected",
                                      )
                                    }
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                          </p>
                        ))}
                        {(carpool.requests || []).length > 0 && (
                          <p>
                            {
                              (carpool.requests || []).filter(
                                (request) => request.status === "pending",
                              ).length
                            }{" "}
                            pending requests
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {editingCarpool && (
            <div
              className="modal-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setEditingCarpool(null);
                }
              }}
            >
              <section
                className="session-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="edit-carpool-heading"
              >
                <div className="modal-heading">
                  <div>
                    <p className="eyebrow">CAMPUS CARPOOL</p>
                    <h2 id="edit-carpool-heading">Edit Carpool</h2>
                  </div>
                  <button
                    type="button"
                    className="modal-close"
                    onClick={() => setEditingCarpool(null)}
                  >
                    ✕
                  </button>
                </div>

                <form
                  className="edit-session-form"
                  onSubmit={saveEditedCarpool}
                >
                  <label>
                    Starting location
                    <input
                      name="startingLocation"
                      value={carpoolForm.startingLocation}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>

                  <label>
                    Destination
                    <input
                      name="destination"
                      value={carpoolForm.destination}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>

                  <label>
                    Stops
                    <input
                      name="stops"
                      value={carpoolForm.stops}
                      onChange={updateCarpoolForm}
                    />
                  </label>

                  <label>
                    Date
                    <input
                      type="date"
                      name="journeyDate"
                      value={carpoolForm.journeyDate}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>

                  <label>
                    Time
                    <input
                      type="time"
                      name="departureTime"
                      value={carpoolForm.departureTime}
                      onChange={updateCarpoolForm}
                      required
                    />
                  </label>

                  <label>
                    Transport type
                    <select
                      name="transportType"
                      value={carpoolForm.transportType}
                      onChange={updateCarpoolForm}
                    >
                      <option value="Bike">Bike</option>
                      <option value="Car">Car</option>
                      <option value="Split InDrive">Split InDrive</option>
                    </select>
                  </label>

                  {carpoolForm.transportType === "Car" && (
                    <label>
                      Seats available
                      <input
                        type="number"
                        name="seatsAvailable"
                        min="1"
                        value={carpoolForm.seatsAvailable}
                        onChange={updateCarpoolForm}
                        required
                      />
                    </label>
                  )}

                  <label>
                    Fare option
                    <select
                      name="fareType"
                      value={carpoolForm.fareType}
                      onChange={updateCarpoolForm}
                    >
                      <option value="Set Fare">Set Fare</option>
                      <option value="Decide in Person">Decide in Person</option>
                    </select>
                  </label>

                  {carpoolForm.fareType === "Set Fare" && (
                    <label>
                      Fare amount
                      <input
                        type="number"
                        name="fareAmount"
                        min="0"
                        value={carpoolForm.fareAmount}
                        onChange={updateCarpoolForm}
                        required
                      />
                    </label>
                  )}

                  <label>
                    Passenger preference
                    <select
                      name="passengerPreference"
                      value={carpoolForm.passengerPreference}
                      onChange={updateCarpoolForm}
                    >
                      <option value="Anyone">Anyone</option>
                      <option value="Girls Only">Girls Only</option>
                    </select>
                  </label>

                  <label>
                    Notes
                    <textarea
                      name="notes"
                      value={carpoolForm.notes}
                      onChange={updateCarpoolForm}
                    />
                  </label>

                  <div className="modal-actions">
                    <button
                      type="button"
                      className="modal-secondary-button"
                      onClick={() => setEditingCarpool(null)}
                    >
                      Discard
                    </button>
                    <button type="submit" className="submit-button">
                      Save Carpool
                    </button>
                  </div>
                </form>
              </section>
            </div>
          )}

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

                {user &&
                  !loading &&
                  !explore.error &&
                  sessions.length === 0 && (
                    <div className="empty-sessions">
                      <h3>No sessions yet</h3>
                      <p>Choose an activity and invite others to join.</p>
                      <button
                        type="button"
                        onClick={() => navigate("Create session")}
                      >
                        Create the first session →
                      </button>
                    </div>
                  )}

                <div className="sessions-grid">
                  {sessions.map((session) => (
                    <article key={session._id} className="session-card">
                      <SessionInfo session={session} />
                      <SessionCountdown session={session} now={now} />

                      {ended(session, now) &&
                        (session.owner || session.joined) && (
                          <>
                            <div className="session-reviews">
                              <h3>Session Reviews</h3>
                              <p>
                                Hosts must confirm attendance before
                                participants can review.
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
                                  onClick={() =>
                                    loadSessionReviews(session._id)
                                  }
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
                                    <div
                                      className="review-item"
                                      key={review._id}
                                    >
                                      <strong>
                                        {review.reviewer?.fullName || "Student"}
                                      </strong>
                                      <p className="review-stars">
                                        {"★".repeat(review.rating)}
                                        {"☆".repeat(5 - review.rating)}
                                      </p>
                                      {review.comment && (
                                        <p>{review.comment}</p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {authToken && (
                                <>
                                  {mySessionReviews[session._id] ===
                                  undefined ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        loadMySessionReview(session._id)
                                      }
                                    >
                                      Check Review Eligibility
                                    </button>
                                  ) : mySessionReviews[session._id] ? (
                                    <p className="review-status">
                                      You have already reviewed this session.
                                    </p>
                                  ) : session.owner ? (
                                    <p>
                                      Hosts cannot review their own sessions.
                                    </p>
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
                                        value={
                                          reviewForms[session._id]?.rating ?? 5
                                        }
                                        onChange={(event) =>
                                          setReviewForms((previous) => ({
                                            ...previous,
                                            [session._id]: {
                                              rating: Number(
                                                event.target.value,
                                              ),
                                              comment:
                                                previous[session._id]
                                                  ?.comment ?? "",
                                            },
                                          }))
                                        }
                                      >
                                        <option value={5}>
                                          ★★★★★ — Excellent
                                        </option>
                                        <option value={4}>
                                          ★★★★☆ — Very good
                                        </option>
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
                                          reviewForms[session._id]?.comment ??
                                          ""
                                        }
                                        onChange={(event) =>
                                          setReviewForms((previous) => ({
                                            ...previous,
                                            [session._id]: {
                                              rating:
                                                previous[session._id]?.rating ??
                                                5,
                                              comment: event.target.value,
                                            },
                                          }))
                                        }
                                      />

                                      <button type="submit">
                                        Submit Review
                                      </button>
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
                              : session.participantCount >=
                                  session.maxParticipants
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

                <form
                  className="edit-session-form"
                  onSubmit={saveEditedSession}
                >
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
                      <strong>{sessionToCancel.title}</strong>? This action
                      cannot be undone.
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
      )}
      <Support user={user} />
    </main>
  );
}

export default App;
