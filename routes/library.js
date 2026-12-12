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
// "/:id/status"보다 먼저 두어 games가 항목 id로 잡히지 않게 한다
router.put("/games/status", libraryStatusController.updateStatuses);
router.post("/", libraryController.create);
router.get("/:id/edit", loadOwnedUserGame, libraryController.edit);
router.put("/:id", loadOwnedUserGame, libraryController.update);
router.put("/:id/status", loadOwnedUserGame, libraryStatusController.updateStatus);
router.delete("/:id", loadOwnedUserGame, libraryController.destroy);
router.get("/:id/journal/new", loadOwnedUserGame, journalController.newForm);
router.post("/:id/journal", loadOwnedUserGame, journalController.create);
router.post("/:id/goals", loadOwnedUserGame, goalController.create);
router.put("/:id/review", loadOwnedUserGame, reviewController.upsert);
router.delete("/:id/review", loadOwnedUserGame, reviewController.destroy);

module.exports = router;
