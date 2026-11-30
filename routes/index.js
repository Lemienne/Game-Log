const express = require("express");
const steamSync = require("../services/steamSync");

const router = express.Router();

router.get("/", function (req, res) {
  // 마지막 동기화가 오래됐으면 화면의 스크립트가 자동 동기화를 시작한다
  const autoSync = steamSync.needsAutoSync(req.user.steam, new Date());
  res.render("index", { title: "GameLog", showSearch: true, autoSync });
});

module.exports = router;
