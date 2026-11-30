const express = require("express");
const journalController = require("../controllers/journalController");

const router = express.Router();

router.get("/", journalController.index);
router.get("/:entryId/edit", journalController.edit);
router.put("/:entryId", journalController.update);
router.delete("/:entryId", journalController.destroy);

module.exports = router;
