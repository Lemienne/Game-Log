const express = require("express");
const libraryController = require("../controllers/libraryController");
const reviewController = require("../controllers/reviewController");
const loadOwnedUserGame = require("../middleware/loadOwnedUserGame");

const router = express.Router();

router.get("/", libraryController.index);
router.post("/", libraryController.create);
router.get("/:id/edit", loadOwnedUserGame, libraryController.edit);
router.put("/:id", loadOwnedUserGame, libraryController.update);
router.delete("/:id", loadOwnedUserGame, libraryController.destroy);
router.put("/:id/review", loadOwnedUserGame, reviewController.upsert);
router.delete("/:id/review", loadOwnedUserGame, reviewController.destroy);

module.exports = router;
