const express = require("express");
const accountController = require("../controllers/accountController");

const router = express.Router();

router.get("/", accountController.index);

module.exports = router;
