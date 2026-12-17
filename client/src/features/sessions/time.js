export function ended(session, now) {
  return now >= Date.parse(session.startTime) + session.durationMinutes * 60000;
}
