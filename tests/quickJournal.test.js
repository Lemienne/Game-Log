const assert = require("node:assert/strict");
const test = require("node:test");
const UserGame = require("../models/UserGame");
const { buildQuickJournalGames } = require("../controllers/quickJournalController");

function userGame(id, status, title, updatedAt, createdAt) {
  return {
    _id: id,
    status,
    game: title ? { _id: "game-" + id, title } : null,
    ownerships: [],
    totalPlaytimeMinutes: 0,
    updatedAt: new Date(updatedAt),
    createdAt: new Date(createdAt),
  };
}

test("빠른 일지 목록은 내 플레이 중·예정 게임을 한 번에 찾아 나누고 정렬한다", async (t) => {
  const rows = [
    userGame("p-old", "playing", "오래 전에 바뀐 게임", "2026-12-01", "2026-11-01"),
    userGame("q-late", "backlog", "나중에 담은 게임", "2026-12-01", "2026-12-05"),
    userGame("p-new", "playing", "최근에 바뀐 게임", "2026-12-10", "2026-11-02"),
    userGame("q-early", "backlog", "먼저 담은 게임", "2026-12-09", "2026-12-02"),
    userGame("gone", "playing", null, "2026-12-11", "2026-12-01"),
  ];
  const find = t.mock.method(UserGame, "find", () => ({
    populate() { return Promise.resolve(rows); },
  }));

  const result = await buildQuickJournalGames("me");

  assert.equal(find.mock.callCount(), 1);
  assert.deepEqual(find.mock.calls[0].arguments[0], { user: "me", status: { $in: ["playing", "backlog"] } });
  assert.deepEqual(result.playing.map((game) => game.title), ["최근에 바뀐 게임", "오래 전에 바뀐 게임"]);
  assert.deepEqual(result.queue.map((game) => game.title), ["먼저 담은 게임", "나중에 담은 게임"]);
  assert.equal(result.playing[0].href, "/library/p-new/journal/new");
});
