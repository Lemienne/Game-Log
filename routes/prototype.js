// 디자인 확인용 예시 화면. 가짜 데이터만 쓰며, 실제 기능 경로와 겹치지 않도록 /prototype 아래에 둔다
const express = require("express");
const router = express.Router();

const BASE = "/prototype";

const libraryGames = [1, 2, 3, 4];
const librarySortOrders = [
  { label: "등록순", key: "added", ascending: [...libraryGames].reverse() },
  { label: "이름순", key: "name", ascending: libraryGames },
  { label: "발매순", key: "release", ascending: [4, 2, 1, 3] },
];
const librarySortOptions = librarySortOrders.flatMap(({ label, key, ascending }) => [
  { label, key: key + "-asc", arrow: "↑", games: ascending },
  { label, key: key + "-desc", arrow: "↓", games: [...ascending].reverse() },
]);

function getLibraryListOptions(query) {
  const tab = query.tab === "wishlist" ? "wishlist" : "owned";
  const selectedSort = librarySortOptions.find(({ key }) => key === query.sort);
  return { tab, sort: selectedSort || librarySortOptions[1], selectedSort };
}

function libraryListHref(tab, sort) {
  const path = BASE + "/library/games";
  const params = new URLSearchParams();
  if (tab === "wishlist") params.set("tab", tab);
  if (sort) params.set("sort", sort.key);
  return params.size ? path + "?" + params : path;
}

router.get("/library", function (req, res) {
  res.render("library/page", {
    title: "라이브러리", screen: "overview", games: libraryGames,
    headerLabel: "라이브러리", headerHref: BASE + "/library", showSearch: true,
  });
});

router.get("/library/games", function (req, res) {
  const { tab, sort, selectedSort } = getLibraryListOptions(req.query);
  const detailQuery = new URLSearchParams();
  if (tab === "wishlist") detailQuery.set("tab", tab);
  if (selectedSort) detailQuery.set("sort", selectedSort.key);

  res.render("library/page", {
    title: "모든 게임",
    screen: "games", games: sort.games, tab, sort, selectedSort,
    tabs: [
      { key: "owned", label: "보유 게임", href: libraryListHref("owned", selectedSort) },
      { key: "wishlist", label: "위시리스트", href: libraryListHref("wishlist", selectedSort) },
    ],
    sortOptions: librarySortOptions.map((option) => ({
      ...option, href: libraryListHref(tab, option),
    })),
    detailQuery: detailQuery.toString(),
    headerBack: BASE + "/library", showSearch: true, showHeaderMore: true,
  });
});

router.get("/library/games/:gameId", function (req, res, next) {
  const game = libraryGames.find((number) => String(number) === req.params.gameId);
  if (!game) return next();

  const { tab, selectedSort } = getLibraryListOptions(req.query);
  res.render("library/page", {
    title: `게임 타이틀 ${game}`, screen: "detail", game,
    headerBack: req.query.from === "home" ? "/" : libraryListHref(tab, selectedSort),
    showSearch: true, showHeaderMore: true,
  });
});

const prototypeScreens = [
  { path: "/search", title: "탐색", screen: "search", headerBack: BASE + "/library", showSearch: true, showHeaderMore: true },
  { path: "/queue", title: "리스트업", screen: "queue", headerLabel: "리스트업", showSearch: true },
  { path: "/journal", title: "기록", screen: "journal", headerLabel: "기록" },
  { path: "/stats", title: "게임 통계", screen: "stats", headerBack: BASE + "/account", showSearch: true, showHeaderMore: true },
  { path: "/login", title: "로그인", screen: "login", headerLabel: "Game Log", headerHref: "/" },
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
