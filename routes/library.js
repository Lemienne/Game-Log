const express = require("express");
const libraryController = require("../controllers/libraryController");
const libraryMenuController = require("../controllers/libraryMenuController");
const libraryStatusController = require("../controllers/libraryStatusController");
const journalController = require("../controllers/journalController");
const goalController = require("../controllers/goalController");
const reviewController = require("../controllers/reviewController");
const loadOwnedUserGame = require("../middleware/loadOwnedUserGame");

const router = express.Router();

router.get("/", libraryMenuController.index);
router.get("/games", libraryController.listGames);
router.post("/", libraryController.create);
router.get("/:id/edit", loadOwnedUserGame, libraryController.edit);
router.put("/:id", loadOwnedUserGame, libraryController.update);
router.put("/:id/status", loadOwnedUserGame, libraryStatusController.updateStatus);
router.delete("/:id", loadOwnedUserGame, libraryController.destroy);
router.post("/:id/journal", loadOwnedUserGame, journalController.create);
router.post("/:id/goals", loadOwnedUserGame, goalController.create);
router.put("/:id/review", loadOwnedUserGame, reviewController.upsert);
router.delete("/:id/review", loadOwnedUserGame, reviewController.destroy);

module.exports = router;
