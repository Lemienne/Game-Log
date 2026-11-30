const express = require("express");
const libraryController = require("../controllers/libraryController");

const router = express.Router();

router.get("/", libraryController.index);

module.exports = router;
