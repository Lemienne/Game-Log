const express = require("express");
const libraryController = require("../controllers/libraryController");

const router = express.Router();

router.get("/", libraryController.queue);

module.exports = router;
