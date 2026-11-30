// 디자인 확인용 예시 화면. 가짜 데이터만 쓰며, 실제 기능 경로와 겹치지 않도록 /prototype 아래에 둔다
const express = require("express");
const router = express.Router();

const BASE = "/prototype";

const prototypeScreens = [
  { path: "/journal", title: "기록", screen: "journal", headerLabel: "기록" },
  { path: "/stats", title: "게임 통계", screen: "stats", headerBack: "/account", showSearch: true, showHeaderMore: true },
];

for (const { path, ...view } of prototypeScreens) {
  router.get(path, function (req, res) {
    res.render("prototype/page", { headerHref: BASE + path, ...view });
  });
}

module.exports = router;
