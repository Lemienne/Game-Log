const express = require("express");
const gameController = require("../controllers/gameController");

const router = express.Router();

// /games/igdb/... 가 /games/:id 에 먼저 잡히지 않도록 위에 둔다
router.get("/igdb/:igdbId", gameController.openFromIgdb);
router.get("/:id", gameController.show);

module.exports = router;
