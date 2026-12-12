const express = require("express");
const queueController = require("../controllers/queueController");

const router = express.Router();

router.get("/", queueController.index);
router.put("/order", queueController.updateOrder);

module.exports = router;
