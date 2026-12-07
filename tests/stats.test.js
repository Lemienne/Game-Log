const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const UserGame = require("../models/UserGame");
const { getSummary, getGenreBreakdown, getPlatformBreakdown } = require("../services/stats");

// 집계 파이프라인에서 이름이 같은 첫 단계를 찾는다
function findStage(pipeline, stageName) {
  for (const stage of pipeline) {
    if (stage[stageName]) {
      return stage[stageName];
    }
  }
  return null;
}

test("통계 요약: 상태별 묶음을 더해 보유·완료·100% 완료 수와 플레이 시간을 낸다", async (t) => {
  const user = new mongoose.Types.ObjectId();
  const aggregate = t.mock.method(UserGame, "aggregate", async () => [
    { _id: { status: "completed", isFullyCompleted: true }, gameCount: 1, playtimeMinutes: 725 },
    { _id: { status: "completed", isFullyCompleted: false }, gameCount: 2, playtimeMinutes: 60 },
    { _id: { status: "playing", isFullyCompleted: false }, gameCount: 3, playtimeMinutes: 95 },
  ]);

  const summary = await getSummary(String(user));

  assert.deepEqual(summary, { playtimeMinutes: 880, owned: 6, completed: 3, fullyCompleted: 1 });
  const pipeline = aggregate.mock.calls[0].arguments[0];
  assert.deepEqual(findStage(pipeline, "$match"), { user, status: { $ne: "wishlist" } });
});

test("통계 요약: 보유 게임이 없으면 모두 0", async (t) => {
  t.mock.method(UserGame, "aggregate", async () => []);

  const summary = await getSummary(new mongoose.Types.ObjectId());

  assert.deepEqual(summary, { playtimeMinutes: 0, owned: 0, completed: 0, fullyCompleted: 0 });
});

test("장르 분포: 이름은 그대로 두고 비율을 소수 첫째 자리까지 반올림한다", async (t) => {
  t.mock.method(UserGame, "aggregate", async () => [
    { _id: "RPG", gameCount: 2 },
    { _id: "미분류", gameCount: 1 },
  ]);

  const genres = await getGenreBreakdown(new mongoose.Types.ObjectId());

  assert.deepEqual(genres, [
    { label: "RPG", gameCount: 2, percent: 66.7 },
    { label: "미분류", gameCount: 1, percent: 33.3 },
  ]);
});

test("장르 분포: 장르가 없는 게임은 미분류로 바꿔서 센다", async (t) => {
  const aggregate = t.mock.method(UserGame, "aggregate", async () => []);

  await getGenreBreakdown(new mongoose.Types.ObjectId());

  const pipeline = aggregate.mock.calls[0].arguments[0];
  const project = findStage(pipeline, "$project");
  assert.deepEqual(project.genre, { $ifNull: ["$gameInfo.genres", "미분류"] });
});

test("플랫폼 분포: 플랫폼 값을 화면 이름으로 바꾸고, 이름표에 없으면 값을 그대로 쓴다", async (t) => {
  t.mock.method(UserGame, "aggregate", async () => [
    { _id: "steam", gameCount: 1 },
    { _id: "switch", gameCount: 1 },
    { _id: "unknown", gameCount: 1 },
  ]);

  const platforms = await getPlatformBreakdown(new mongoose.Types.ObjectId());

  assert.deepEqual(platforms, [
    { label: "PC · Steam", gameCount: 1, percent: 33.3 },
    { label: "Nintendo Switch", gameCount: 1, percent: 33.3 },
    { label: "unknown", gameCount: 1, percent: 33.3 },
  ]);
});

test("플랫폼 분포: 보유 게임이 없으면 빈 목록", async (t) => {
  t.mock.method(UserGame, "aggregate", async () => []);

  const platforms = await getPlatformBreakdown(new mongoose.Types.ObjectId());

  assert.deepEqual(platforms, []);
});
