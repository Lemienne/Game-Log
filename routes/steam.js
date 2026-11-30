const express = require("express");
const steamController = require("../controllers/steamController");

const router = express.Router();

router.get("/link", steamController.link);
router.get("/callback", steamController.callback);
router.post("/unlink", steamController.unlink);

module.exports = router;
