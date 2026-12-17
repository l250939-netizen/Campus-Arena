const router = require("express").Router();
const controller = require("../controllers/session");
const auth = require("../middleware/authMiddleware");
const verified = require("../middleware/requireVerifiedUser");
const campus = require("../middleware/campus");
router.use(auth, verified, campus);
const mongoose = require("mongoose");
router.param("id", (req, res, next, id) =>
  mongoose.isObjectIdOrHexString(id)
    ? next()
    : res.status(400).json({ message: "Invalid session ID." }),
);
router.get("/", controller.list);
router.get("/my", controller.hosted);
router.post("/", controller.create);
router.post("/:id/join", controller.join);
router.post("/:id/attendance", controller.attendance);
router.patch("/:id", controller.edit);
router.delete("/:id", controller.cancel);
module.exports = router;
