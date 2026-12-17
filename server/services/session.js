const editableFields = [
  "title",
  "category",
  "audience",
  "location",
  "startTime",
  "durationMinutes",
  "maxParticipants",
  "studyDetails",
];

function sessionFields(body) {
  return Object.fromEntries(
    editableFields
      .filter((field) => Object.hasOwn(body, field))
      .map((field) => [field, body[field]]),
  );
}

function summary(session, user) {
  const {
    participants = [],
    createdBy,
    _id,
    title,
    category,
    audience,
    startTime,
    durationMinutes,
    maxParticipants,
    studyDetails,
  } = session;
  const details = {
    _id,
    title,
    category,
    audience,
    startTime,
    durationMinutes,
    maxParticipants,
    studyDetails,
  };
  const joined = participants.some((id) => id.equals(user._id));
  const owner = createdBy.equals(user._id);
  if (joined || owner) details.location = session.location;
  return {
    ...details,
    joined,
    owner,
    participantCount: 1 + participants.length,
  };
}

function validSession(data) {
  return (
    new Date(data.startTime).getTime() > Date.now() &&
    (data.category !== "Study Session" ||
      ["topic", "department", "batch"].every(
        (key) =>
          typeof data.studyDetails?.[key] === "string" &&
          data.studyDetails[key].trim().length > 0,
      ))
  );
}

module.exports = { sessionFields, summary, validSession };
