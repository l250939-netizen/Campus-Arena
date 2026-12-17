const router = require("express").Router();
const controller = require("../controllers/account");
router.use(
  require("../middleware/authMiddleware"),
  require("../middleware/requireVerifiedUser"),
  require("../middleware/campus"),
);
router.post("/feedback", require("../controllers/feedback").create);
router.get("/", controller.profile);
router.patch("/", controller.edit);
router.delete("/", controller.remove);
router.get("/activity", controller.activity);
router.get("/notifications", controller.notifications);
router.post("/read", controller.read);
module.exports = router;
