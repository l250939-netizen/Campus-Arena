const authMiddleware = require("../middleware/authMiddleware");
const requireVerifiedUser = require("../middleware/requireVerifiedUser");
const express = require("express");
const mongoose = require("mongoose");
const Session = require("../models/Session");

const router = express.Router();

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

const { page } = require("../utils/page");
router.use(authMiddleware, requireVerifiedUser);
router.param("id", (req, res, next, id) =>
  mongoose.isObjectIdOrHexString(id)
    ? next()
    : res.status(400).json({ message: "Invalid session ID." }),
);

function summary(session, user) {
  const {
    participants,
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

router.get("/", async (req, res) => {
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
  if (req.user.gender !== "Female")
    filter.$and = [{ $or: [{ audience: "All" }, { createdBy: req.user._id }] }];
  const sessions = await page(
    Session.find(filter).select("-attendance").sort({ startTime: -1, _id: -1 }),
    req,
  );
  res.json(sessions.map((item) => summary(item, req.user)));
});

router.get("/my", async (req, res) => {
  res.json(
    await page(
      Session.find({ createdBy: req.user._id, cancelled: { $ne: true } })
        .sort({ startTime: -1, _id: -1 })
        .populate("participants", "fullName"),
      req,
    ),
  );
});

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

// POST: Create a new Session

router.post("/", async (req, res) => {
  try {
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
      return res
        .status(400)
        .json({
          message: "Choose a future time and complete all study details.",
        });
    const session = await Session.create({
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
  } catch (error) {
    res.status(400).json({
      message: "Failed to create Session",
    });
  }
});

// POST: Join a Session
router.post("/:id/join", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid session ID." });
    }

    const session = await Session.findOne({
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

    const updatedSession = await Session.findOneAndUpdate(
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
      const currentSession = await Session.findOne({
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
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The session changed. Refresh and try again." });
    }
    res.status(500).json({
      message: "Failed to join Session.",
    });
  }
});

// POST: Record attendance for a joined participant
router.post("/:id/attendance", async (req, res) => {
  try {
    const { id } = req.params;
    const { participantId, attended } = req.body;

    const session = await Session.findOne({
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
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The session changed. Refresh and try again." });
    }
    console.error(
      "Attendance update error:",
      error.name,
      res.get("X-Request-Id"),
    );
    return res.status(500).json({ message: "Failed to record attendance." });
  }
});

// PATCH: Edit a Session (creator only)
router.patch("/:id", async (req, res) => {
  try {
    const session = await Session.findOne({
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
      return res
        .status(400)
        .json({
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
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError) {
      return res
        .status(409)
        .json({ message: "The session changed. Refresh and try again." });
    }
    res.status(400).json({
      message: "Failed to update Session.",
    });
  }
});

// DELETE: Cancel a Session (creator only)
router.delete("/:id", async (req, res) => {
  try {
    const session = await Session.findOne({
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
  } catch (error) {
    if (error instanceof mongoose.Error.VersionError)
      return res
        .status(409)
        .json({ message: "Session changed. Refresh before cancelling." });
    res.status(500).json({
      message: "Failed to cancel Session.",
    });
  }
});

module.exports = router;
