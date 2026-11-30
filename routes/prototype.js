// 디자인 확인용 예시 화면. 가짜 데이터만 쓰며, 실제 기능 경로와 겹치지 않도록 /prototype 아래에 둔다
const express = require("express");
const router = express.Router();

const BASE = "/prototype";

const prototypeScreens = [
  { path: "/journal", title: "기록", screen: "journal", headerLabel: "기록" },
  { path: "/stats", title: "게임 통계", screen: "stats", headerBack: BASE + "/account", showSearch: true, showHeaderMore: true },
];

for (const { path, ...view } of prototypeScreens) {
  router.get(path, function (req, res) {
    res.render("prototype/page", { headerHref: BASE + path, ...view });
  });
}

router.get("/account", function (req, res) {
  // Steam 연결 여부는 steam.steamId 유무로 판단한다 (models/User.js)
  const steamState = req.user?.steam?.steamId ? "connected" : "unregistered";

  res.render("prototype/page", {
    title: "계정", screen: "account", headerLabel: "계정",
    headerHref: BASE + "/account", steamState,
  });
});

module.exports = router;
