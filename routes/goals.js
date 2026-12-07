const express = require("express");
const goalController = require("../controllers/goalController");

const router = express.Router();

router.patch("/:goalId", goalController.update);
router.delete("/:goalId", goalController.destroy);

module.exports = router;
