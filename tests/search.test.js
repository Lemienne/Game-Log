const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const ejs = require("ejs");

const igdbClient = require("../services/igdbClient");
const gameCatalog = require("../services/gameCatalog");
const searchController = require("../controllers/searchController");

test("한국어 제목 검색: 띄어쓰기와 IGDB 응답 순서가 달라도 정확한 제목을 먼저 표시한다", async (t) => {
  const query = t.mock.method(igdbClient, "query", async (endpoint, body) => {
    if (endpoint === "game_localizations") {
      assert.match(body, /where region = 2 & /);
      for (const character of "페르소나5") {
        assert.ok(body.includes('name ~ *"' + character + '"*'));
      }
      return [
        { game: 777, name: "페르소나5 택티카" },
        { game: 123, name: "페르소나 4 더 골든" },
        { game: 9927, name: "페르소나 5" },
        { game: 9927, name: "페르소나 5 에디션" },
      ];
    }
    assert.equal(endpoint, "games");
    assert.match(body, /where id = \(9927,777\) & game_type = \(0,8,9\)/);
    return [{ id: 777, name: "Persona 5 Tactica" }, { id: 9927, name: "Persona 5" }];
  });

  for (const term of ["페르소나 5", "페르소나5", "페르 소나 5", "페르소나 5"]) {
    const results = await gameCatalog.search(term);
    assert.deepEqual(results.map((game) => [game.title, game.localizedTitle]), [
      ["Persona 5", "페르소나 5"],
      ["Persona 5 Tactica", "페르소나5 택티카"],
    ]);
  }
  assert.equal(query.mock.callCount(), 8);
});

test("한국어 제목 검색: 문장 부호와 띄어쓰기가 달라도 제목을 찾는다", async (t) => {
  const query = t.mock.method(igdbClient, "query", async (endpoint, body) => {
    if (endpoint === "game_localizations") {
      assert.doesNotMatch(body, /name ~ \*":"\*/);
      return [
        { game: 14593, name: "할로우 나이트" },
        { game: 115289, name: "할로우 나이트: 실크송" },
      ];
    }
    assert.equal(endpoint, "games");
    assert.match(body, /where id = \(115289\) & game_type = \(0,8,9\)/);
    return [{ id: 115289, name: "Hollow Knight: Silksong" }];
  });

  for (const term of ["할로우 나이트 실크송", "할로우나이트:실크송"]) {
    const results = await gameCatalog.search(term);
    assert.deepEqual(results.map((game) => [game.title, game.localizedTitle]), [
      ["Hollow Knight: Silksong", "할로우 나이트: 실크송"],
    ]);
  }
  assert.equal(query.mock.callCount(), 4);
});

test("영어 제목 검색: 기존 검색 방식과 결과 순서를 유지하며 한국어 제목을 함께 표시한다", async (t) => {
  const query = t.mock.method(igdbClient, "query", async (endpoint, body) => {
    assert.equal(endpoint, "games");
    assert.match(body, /^search "persona 5"; fields /);
    assert.match(body, /where game_type = \(0,8,9\); limit 20;/);
    assert.match(body, /game_localizations.name, game_localizations.region/);
    return [{
      id: 9927,
      name: "Persona 5",
      game_localizations: [{ name: "ペルソナ5", region: 3 }, { name: "페르소나 5", region: 2 }],
    }, { id: 777, name: "Persona 5 Tactica" }];
  });
  const results = await gameCatalog.search("persona 5");
  assert.deepEqual(results.map((game) => [game.igdbId, game.localizedTitle]), [[9927, "페르소나 5"], [777, null]]);
  assert.equal(query.mock.callCount(), 1);
});

async function searchPage(keyword) {
  const response = {
    async render(view, data) {
      this.html = await ejs.renderFile(path.join(__dirname, "..", "views", view + ".ejs"), {
        ...data,
        showNavigation: false,
        flash: null,
      });
    },
  };
  await searchController.index({ query: { q: keyword } }, response);
  return response.html;
}

test("한국어 검색 결과가 없으면 영어 제목 안내를 검색 화면에 표시한다", async (t) => {
  const query = t.mock.method(igdbClient, "query", async () => []);
  assert.match(await searchPage("없는 게임"), /영어 제목으로 검색해 보세요/);
  assert.equal(query.mock.callCount(), 1);
  assert.doesNotMatch(await searchPage("no game"), /영어 제목으로 검색해 보세요/);
});

test("검색 화면은 결과의 한국어 제목을 보여 주고 IGDB 오류는 별도로 안내한다", async (t) => {
  const query = t.mock.method(igdbClient, "query", async (endpoint) => {
    if (endpoint === "game_localizations") {
      return [{ game: 9927, name: "페르소나 5 <한글판>" }];
    }
    return [{ id: 9927, name: "Persona 5" }];
  });
  const html = await searchPage("페르소나5");
  assert.match(html, /\/games\/igdb\/9927/);
  assert.match(html, /Persona 5/);
  assert.match(html, /페르소나 5 &lt;한글판&gt;/);

  query.mock.mockImplementation(async () => {
    const error = new Error("게임 정보를 불러오지 못했습니다.");
    error.status = 502;
    throw error;
  });
  const errorPage = await searchPage("페르소나5");
  assert.match(errorPage, /role="alert">게임 정보를 불러오지 못했습니다./);
  assert.doesNotMatch(errorPage, /영어 제목으로 검색해 보세요/);
});
