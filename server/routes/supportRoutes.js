const router = require("express").Router();
const controller = require("../controllers/support");
router.post("/bug-report", controller.report);
module.exports = router;
