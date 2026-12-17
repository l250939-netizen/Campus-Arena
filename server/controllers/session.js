const mongoose = require("mongoose");
const { page } = require("../utils/page");
const { sessionFields, summary, validSession } = require("../services/session");

exports.list = async (req, res) => {
  const filter = {
    cancelled: { $ne: true },
    $or: [
      { participants: req.user._id },
      { createdBy: req.user._id },
      {
        startTime: { $gte: new Date(Date.now() - 86400000) },
        $expr: {
          $gt: [
            {
              $add: ["$startTime", { $multiply: ["$durationMinutes", 60000] }],
            },
            "$$NOW",
          ],
        },
      },
    ],
  };
  require("../services/search").applySearch(
    filter,
    req.query,
    "title",
    "category",
  );
  if (req.user.gender !== "Female")
    filter.$and = [{ $or: [{ audience: "All" }, { createdBy: req.user._id }] }];
  const sessions = await page(
    req.campus.Session.find(filter)
      .select(
        "title category audience startTime durationMinutes maxParticipants studyDetails participants createdBy location",
      )
      .lean()
      .sort({ startTime: -1, _id: -1 }),
    req,
  );
  const ratings = await require("../services/reputation")(
    req.campus,
    sessions.map((item) => item.createdBy),
  );
  res.json(
    sessions.map((item) => ({
      ...summary(item, req.user),
      hostRating: ratings.get(String(item.createdBy)),
    })),
  );
};

exports.hosted = async (req, res) => {
  res.json(
    await page(
      req.campus.Session.find({
        createdBy: req.user._id,
        cancelled: { $ne: true },
      })
        .sort({ startTime: -1, _id: -1 })
        .populate(req.campus.person("participants")),
      req,
    ),
  );
};

exports.create = async (req, res) => {
  const studyDetails =
    req.body.studyDetails &&
    typeof req.body.studyDetails === "object" &&
    !Array.isArray(req.body.studyDetails)
      ? {
          topic: req.body.studyDetails.topic,
          department: req.body.studyDetails.department,
          batch: req.body.studyDetails.batch,
        }
      : undefined;

  if (!validSession(req.body))
    return res.status(400).json({
      message: "Choose a future time and complete all study details.",
    });
  const session = await req.campus.Session.create({
    title: req.body.title,
    category: req.body.category,
    audience: req.body.audience,
    location: req.body.location,
    startTime: req.body.startTime,
    durationMinutes: req.body.durationMinutes,
    maxParticipants: req.body.maxParticipants,
    studyDetails,
    createdBy: req.user._id,
    participants: [],
    attendance: [],
  });

  res.status(201).json(session);
};

exports.join = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid session ID." });
  }

  const session = await req.campus.Session.findOne({
    _id: req.params.id,
    cancelled: { $ne: true },
  });

  if (!session) {
    return res.status(404).json({
      message: "Session not found.",
    });
  }

  const userId = req.user._id;

  if (session.createdBy.equals(userId)) {
    return res.status(400).json({
      message: "You cannot join your own Session.",
    });
  }

  const allowedAudiences =
    req.user.gender === "Female" ? ["All", "Girls only"] : ["All"];

  if (!allowedAudiences.includes(session.audience)) {
    return res.status(403).json({
      message: "This session is for female participants only.",
    });
  }

  if (
    session.participants.some((participantId) => participantId.equals(userId))
  ) {
    return res.status(400).json({
      message: "You have already joined this Session.",
    });
  }

  const endTime =
    new Date(session.startTime).getTime() +
    Number(session.durationMinutes) * 60 * 1000;
  if (Date.now() >= endTime) {
    return res.status(400).json({ message: "This session has ended." });
  }

  const updatedSession = await req.campus.Session.findOneAndUpdate(
    {
      _id: session._id,
      createdBy: { $ne: userId },
      participants: { $ne: userId },
      audience: { $in: allowedAudiences },
      cancelled: { $ne: true },
      $expr: {
        $and: [
          {
            $gt: [
              {
                $add: [
                  "$startTime",
                  { $multiply: ["$durationMinutes", 60000] },
                ],
              },
              "$$NOW",
            ],
          },
          {
            $lt: [
              { $add: [1, { $size: { $ifNull: ["$participants", []] } }] },
              "$maxParticipants",
            ],
          },
        ],
      },
    },
    { $addToSet: { participants: userId }, $inc: { __v: 1 } },
    { returnDocument: "after", runValidators: true },
  );

  if (!updatedSession) {
    const currentSession = await req.campus.Session.findOne({
      _id: req.params.id,
      cancelled: { $ne: true },
    });

    if (!currentSession) {
      return res.status(404).json({ message: "Session not found." });
    }

    if (!allowedAudiences.includes(currentSession.audience)) {
      return res.status(403).json({
        message: "This session is for female participants only.",
      });
    }

    if (
      currentSession.participants.some((participantId) =>
        participantId.equals(userId),
      )
    ) {
      return res
        .status(400)
        .json({ message: "You have already joined this Session." });
    }

    return res.status(400).json({ message: "This Session is full." });
  }

  res.json({
    message: "You joined the Session successfully.",
    session: summary(updatedSession, req.user),
  });
};

exports.attendance = async (req, res) => {
  const { id } = req.params;
  const { participantId, attended } = req.body;

  const session = await req.campus.Session.findOne({
    _id: id,
    cancelled: { $ne: true },
  });

  if (!session) {
    return res.status(404).json({ message: "Session not found." });
  }

  if (!session.createdBy.equals(req.user._id)) {
    return res.status(403).json({
      message: "Only the host can record attendance for this session.",
    });
  }

  const endTime =
    new Date(session.startTime).getTime() +
    Number(session.durationMinutes) * 60 * 1000;

  if (Date.now() < endTime) {
    return res.status(400).json({
      message: "Attendance can only be recorded after the session ends.",
    });
  }

  if (!participantId || !mongoose.Types.ObjectId.isValid(participantId)) {
    return res
      .status(400)
      .json({ message: "A valid participant ID is required." });
  }

  const participantExists = session.participants.some((userId) =>
    userId.equals(participantId),
  );

  if (!participantExists) {
    return res
      .status(400)
      .json({ message: "This student did not join the session." });
  }

  const attendanceEntry = session.attendance.find(
    (entry) => entry.user && entry.user.toString() === participantId,
  );

  if (typeof attended !== "boolean") {
    return res
      .status(400)
      .json({ message: "Attendance must be true or false." });
  }
  const present = attended;

  if (attendanceEntry) {
    attendanceEntry.present = present;
    attendanceEntry.markedAt = new Date();
  } else {
    session.attendance.push({
      user: participantId,
      present,
      markedAt: new Date(),
    });
  }

  await session.save();

  return res.json({
    message: present ? "Attendance recorded." : "Attendance updated.",
    attendance: session.attendance,
  });
};

exports.edit = async (req, res) => {
  const session = await req.campus.Session.findOne({
    _id: req.params.id,
    cancelled: { $ne: true },
  });

  if (!session) {
    return res.status(404).json({
      message: "Session not found.",
    });
  }

  // Only the creator can edit this Session
  if (!session.createdBy.equals(req.user._id)) {
    return res.status(403).json({
      message: "You can only edit Sessions you created.",
    });
  }

  if (session.startTime <= new Date())
    return res
      .status(409)
      .json({ message: "Started sessions cannot be changed." });
  const audience = session.audience;
  session.set(sessionFields(req.body));
  if (
    !validSession(session) ||
    (session.participants.length && session.audience !== audience)
  )
    return res.status(400).json({
      message:
        "Check date and study details. Audience cannot change after booking.",
    });

  // Do not reduce the capacity below the current number of people
  const currentParticipants = 1 + session.participants.length;

  if (session.maxParticipants < currentParticipants) {
    return res.status(400).json({
      message: `Participant limit cannot be lower than the ${currentParticipants} people already in this Session.`,
    });
  }

  await session.save();

  res.json({
    message: "Session updated successfully.",
    session,
  });
};

exports.cancel = async (req, res) => {
  const session = await req.campus.Session.findOne({
    _id: req.params.id,
    cancelled: { $ne: true },
  });

  if (!session) {
    return res.status(404).json({
      message: "Session not found.",
    });
  }

  // Only the creator can cancel this Session
  if (!session.createdBy.equals(req.user._id)) {
    return res.status(403).json({
      message: "You can only cancel Sessions you created.",
    });
  }

  if (session.startTime <= new Date())
    return res
      .status(409)
      .json({ message: "Started sessions cannot be cancelled." });
  session.cancelled = true;
  await session.save();

  res.json({
    message: "Session cancelled successfully.",
  });
};
