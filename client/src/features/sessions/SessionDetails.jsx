const when = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function SessionInfo({ session }) {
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

export function SessionCountdown({ session, now }) {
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
