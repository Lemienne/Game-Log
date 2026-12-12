const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const UserGame = require("../models/UserGame");
const { applyStatusChange, needsOwnedPlatform } = require("../controllers/libraryController");

function buildUserGame(status, ownerships) {
  return new UserGame({
    user: new mongoose.Types.ObjectId(),
    game: new mongoose.Types.ObjectId(),
    status,
    ownerships,
  });
}

function getPlatforms(userGame) {
  const platforms = [];
  for (const ownership of userGame.ownerships) {
    platforms.push(ownership.platform + ":" + ownership.source + ":" + ownership.playtimeMinutes);
  }
  return platforms;
}

test("보유 플랫폼이 있으면 상태만 바뀌고 플랫폼과 플레이 시간은 그대로다", () => {
  const userGame = buildUserGame("backlog", [{ platform: "pc", source: "manual", playtimeMinutes: 90 }]);

  const errors = applyStatusChange(userGame, "playing");

  assert.deepEqual(errors, []);
  assert.equal(userGame.status, "playing");
  assert.deepEqual(getPlatforms(userGame), ["pc:manual:90"]);
});

test("위시리스트에서 다른 상태로 바꾸려면 보유 플랫폼이 필요하다", () => {
  const userGame = buildUserGame("wishlist", []);

  const errors = applyStatusChange(userGame, "playing");

  assert.equal(errors.length, 1);
  assert.equal(needsOwnedPlatform(errors), true);
  assert.equal(userGame.status, "wishlist");
});

test("Steam에서 온 항목은 위시리스트로 바꿀 수 없다", () => {
  const userGame = buildUserGame("playing", [
    { platform: "steam", source: "steam", steamAppId: 10, playtimeMinutes: 30 },
  ]);

  const errors = applyStatusChange(userGame, "wishlist");

  assert.equal(errors.length, 1);
  assert.equal(needsOwnedPlatform(errors), false);
  assert.equal(userGame.status, "playing");
  assert.deepEqual(getPlatforms(userGame), ["steam:steam:30"]);
});

test("위시리스트로 바꾸면 직접 등록한 플랫폼이 지워진다", () => {
  const userGame = buildUserGame("backlog", [{ platform: "switch", source: "manual", playtimeMinutes: 0 }]);

  const errors = applyStatusChange(userGame, "wishlist");

  assert.deepEqual(errors, []);
  assert.equal(userGame.status, "wishlist");
  assert.deepEqual(getPlatforms(userGame), []);
});

test("Steam과 직접 등록 플랫폼이 함께 있으면 둘 다 남긴다", () => {
  const userGame = buildUserGame("playing", [
    { platform: "steam", source: "steam", steamAppId: 10, playtimeMinutes: 30 },
    { platform: "switch", source: "manual", playtimeMinutes: 15 },
  ]);

  const errors = applyStatusChange(userGame, "completed");

  assert.deepEqual(errors, []);
  assert.equal(userGame.status, "completed");
  assert.deepEqual(getPlatforms(userGame), ["steam:steam:30", "switch:manual:15"]);
});
