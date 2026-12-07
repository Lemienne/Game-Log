const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const createError = require("http-errors");
const ejs = require("ejs");

const Game = require("../models/Game");
const UserGame = require("../models/UserGame");
const gameController = require("../controllers/gameController");
const reviewController = require("../controllers/reviewController");
const igdbClient = require("../services/igdbClient");

test("게임 상세: IGDB가 실패해도 저장된 정보와 안내를 렌더링한다", async (t) => {
  const cachedGame = {
    _id: "507f191e810c19729de860ea",
    title: "저장된 게임",
    igdbId: 13,
    metadataFetchedAt: new Date(0),
    genres: [],
    platforms: [],
    developers: [],
    publishers: [],
  };
  t.mock.method(Game, "findById", async () => cachedGame);
  t.mock.method(UserGame, "findOne", async () => null);
  t.mock.method(reviewController, "buildPublicReviewSection", async () => ({
    ratingCount: 0,
    items: [],
  }));
  t.mock.method(igdbClient, "query", async () => {
    throw createError(502, "IGDB 요청 실패");
  });

  let rendered;
  const res = { render: (...args) => { rendered = args; } };
  await gameController.show({ params: { id: cachedGame._id }, user: { _id: "user" }, query: {} }, res);
  assert.ok(rendered, "상세 화면을 렌더링해야 한다");
  const [view, locals] = rendered;
  const html = await ejs.renderFile(path.join(__dirname, "../views", view + ".ejs"), {
    showNavigation: false,
    flash: null,
    headerLabel: null,
    headerHref: null,
    showHeaderMore: false,
    ...locals,
  });
  assert.match(html, /저장된 게임/);
  assert.match(html, /최신 게임 정보를 가져오지 못해 저장된 정보를 표시합니다/);
  assert.match(html, /커버 없음/);
  assert.match(html, /href="#my-library"/);
});

test("IGDB 게임을 캐시에 찾지 못해 API가 실패하면 검색 화면으로 돌아간다", async (t) => {
  t.mock.method(Game, "findOne", async () => null);
  t.mock.method(igdbClient, "query", async () => {
    throw createError(502, "IGDB 요청 실패");
  });
  const req = { params: { igdbId: "13" }, session: {} };
  let location;
  await gameController.openFromIgdb(req, { redirect: (url) => { location = url; } });
  assert.equal(location, "/search");
  assert.equal(req.session.flash, "IGDB 요청 실패");
});
