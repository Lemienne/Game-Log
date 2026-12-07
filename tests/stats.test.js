const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const UserGame = require("../models/UserGame");
const { getSummary } = require("../services/stats");

test("통계는 사용자별 보유 항목만 집계하고 중복 플랫폼/장르를 제거한다", async (t) => {
  const user = new mongoose.Types.ObjectId();
  const aggregate = t.mock.method(UserGame, "aggregate", async () => [{
    totals: [{ playtimeMinutes: 137, owned: 2, completed: 1, fullyCompleted: 1 }],
    genres: [{ _id: "RPG", gameCount: 2 }, { _id: "액션", gameCount: 1 }],
    platforms: [{ _id: "steam", gameCount: 1 }, { _id: "switch", gameCount: 1 }],
  }]);

  assert.deepEqual(await getSummary(String(user)), {
    playtimeMinutes: 137, owned: 2, completed: 1, fullyCompleted: 1,
    genres: [{ label: "RPG", gameCount: 2, percent: 66.7 }, { label: "액션", gameCount: 1, percent: 33.3 }],
    platforms: [
      { label: "PC · Steam", gameCount: 1, percent: 50 },
      { label: "Nintendo Switch", gameCount: 1, percent: 50 },
    ],
  });
  const [match, { $facet: facet }] = aggregate.mock.calls[0].arguments[0];
  assert.deepEqual(match.$match, { user, status: { $ne: "wishlist" } });
  assert.deepEqual(facet.platforms[0].$project.platforms, { $setUnion: ["$ownerships.platform", []] });
  assert.ok(facet.genres[1].$project.genres.$setUnion);
  assert.deepEqual(facet.genres[2].$project.genres.$cond[2], ["미분류"]);
});

test("보유 게임이 없을 때 통계는 0과 빈 목록을 반환한다", async (t) => {
  t.mock.method(UserGame, "aggregate", async () => [{ totals: [], genres: [], platforms: [] }]);
  assert.deepEqual(await getSummary(new mongoose.Types.ObjectId()), {
    playtimeMinutes: 0, owned: 0, completed: 0, fullyCompleted: 0, genres: [], platforms: [],
  });
});
