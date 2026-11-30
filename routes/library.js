const express = require("express");
const libraryController = require("../controllers/libraryController");
const loadOwnedUserGame = require("../middleware/loadOwnedUserGame");

const router = express.Router();

router.get("/", libraryController.index);
router.post("/", libraryController.create);
router.get("/:id/edit", loadOwnedUserGame, libraryController.edit);
router.put("/:id", loadOwnedUserGame, libraryController.update);
router.delete("/:id", loadOwnedUserGame, libraryController.destroy);

module.exports = router;
