const express = require("express");
const journalController = require("../controllers/journalController");
const recordController = require("../controllers/recordController");

const router = express.Router();

router.get("/", recordController.index);
router.get("/:entryId/edit", journalController.edit);
router.put("/:entryId", journalController.update);
router.delete("/:entryId", journalController.destroy);

module.exports = router;
