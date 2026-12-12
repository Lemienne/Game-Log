const assert = require("node:assert/strict");
const test = require("node:test");
const UserGame = require("../models/UserGame");
const JournalEntry = require("../models/JournalEntry");
const { index } = require("../controllers/homeController");

function query(rows) {
  return {
    sort() { return this; },
    limit() { return this; },
    populate() { return this; },
    async lean() { return rows; },
  };
}

test("홈은 현재 사용자 데이터와 자동 Steam 동기화 상태를 그린다", async (t) => {
  const game = { _id: "example", title: "게임 제목" };
  const item = { game, ownerships: [{ platform: "steam" }], totalPlaytimeMinutes: 65 };
  const findGame = t.mock.method(UserGame, "find", ({ status }) =>
    query(status === "playing" ? [item, { game: null }] : []));
  const findJournal = t.mock.method(JournalEntry, "find", () => query([
    { game, title: "일지 제목", body: "기록 내용", playedOn: new Date("2026-12-03T00:00:00Z") },
  ]));
  let response;
  await index({ user: { _id: "active-user", steam: { lastSyncStatus: "error" } } }, {
    render(view, locals) { response = { view, locals }; },
  });
  assert.deepEqual(findGame.mock.calls.map(({ arguments: args }) => args[0]), [
    { user: "active-user", status: "playing" }, { user: "active-user", status: "backlog" },
  ]);
  assert.deepEqual(findJournal.mock.calls[0].arguments, [{ user: "active-user" }]);
  assert.equal(response.view, "index");
  assert.equal(response.locals.playing.length, 1);
  assert.equal(response.locals.playing[0].playtimeText, "1시간 5분");
  assert.equal(response.locals.entries[0].href, "/games/example?tab=journal#records");
  assert.equal(response.locals.entries[0].metaText, "12.03 · 플레이 일지");
  assert.equal(response.locals.queue.length, 0);
  assert.equal(response.locals.autoSync, true);
  assert.match(response.locals.steamStatusText, /동기화가 실패/);
});
