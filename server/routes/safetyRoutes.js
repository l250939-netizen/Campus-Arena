const router = require("express").Router();
const handler = require("../controllers/safety");
const { isAdmin } = require("../services/admin");
router.use(
  require("../middleware/authMiddleware"),
  require("../middleware/requireVerifiedUser"),
  require("../middleware/campus"),
);
router.post("/report", handler.report);
router.post("/block", handler.block);
router.get("/blocks", handler.blocks);
router.delete("/blocks/:id", handler.unblock);
router.use("/admin", (req, res, next) =>
  isAdmin(req.user)
    ? next()
    : res.status(403).json({ message: "Administrator access required." }),
);
router.get("/admin/feedback", require("../controllers/feedback").list);
router.get("/admin", handler.dashboard);
router.get("/admin/users", handler.users);
router.get("/admin/reports", handler.reports);
router.get("/admin/audit", handler.audit);
router.post("/admin/users/:id", handler.manage);
router.post("/admin/reports/:id", handler.moderate);
module.exports = router;
