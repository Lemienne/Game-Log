const test = require("node:test");
const assert = require("node:assert");

const { planSync, countUnmatchedGames, needsAutoSync } = require("../services/steamSync");
const { toOwnedGames } = require("../services/steamClient");

const PLAYED_AT = new Date("2026-11-01T00:00:00Z");

function makeGamesByAppId(entries) {
  const gamesByAppId = new Map();
  for (const entry of entries) {
    gamesByAppId.set(entry.appId, entry.game);
  }
  return gamesByAppId;
}

function steamOwnership(steamAppId, playtimeMinutes, lastPlayedAt) {
  return { _id: "own-" + steamAppId, platform: "steam", source: "steam", steamAppId, playtimeMinutes, lastPlayedAt };
}

test("Steam 응답 변환: 필드 이름을 바꾸고 Unix 초를 Date로 만든다", () => {
  const data = {
    response: {
      game_count: 2,
      games: [
        { appid: 570, name: "Dota 2", playtime_forever: 120, rtime_last_played: 1761955200 },
        { appid: 730, name: "Counter-Strike 2", playtime_forever: 0, rtime_last_played: 0 },
      ],
    },
  };

  assert.deepStrictEqual(toOwnedGames(data), [
    { appId: 570, name: "Dota 2", playtimeMinutes: 120, lastPlayedAt: new Date("2025-11-01T00:00:00Z") },
    { appId: 730, name: "Counter-Strike 2", playtimeMinutes: 0 },
  ]);
});

test("Steam 응답 변환: 게임 세부 정보가 비공개라 games가 없으면 빈 배열", () => {
  assert.deepStrictEqual(toOwnedGames({ response: {} }), []);
  assert.deepStrictEqual(toOwnedGames({}), []);
});

test("planSync: 라이브러리에 없는 게임은 Steam 원소 하나로 새로 만들고 스냅샷을 남긴다", () => {
  const ownedGames = [{ appId: 570, name: "Dota 2", playtimeMinutes: 120, lastPlayedAt: PLAYED_AT }];
  const gamesByAppId = makeGamesByAppId([{ appId: 570, game: { _id: "g1" } }]);

  const plan = planSync([], ownedGames, gamesByAppId);

  assert.deepStrictEqual(plan.toUpdate, []);
  assert.deepStrictEqual(plan.toCreate, [
    {
      gameId: "g1",
      ownerships: [
        { platform: "steam", source: "steam", steamAppId: 570, playtimeMinutes: 120, lastPlayedAt: PLAYED_AT },
      ],
      snapshots: [{ steamAppId: 570, playtimeMinutes: 120 }],
    },
  ]);
});

test("planSync: 기존 항목은 Steam 원소의 시간만 고치고 수동 원소는 그대로 둔다", () => {
  const manualOwnership = { _id: "own-switch", platform: "switch", source: "manual", playtimeMinutes: 30 };
  const userGame = {
    _id: "ug1",
    game: "g1",
    status: "playing",
    ownerships: [manualOwnership, steamOwnership(570, 100, undefined)],
  };
  const ownedGames = [{ appId: 570, name: "Dota 2", playtimeMinutes: 150, lastPlayedAt: PLAYED_AT }];
  const gamesByAppId = makeGamesByAppId([{ appId: 570, game: { _id: "g1" } }]);

  const plan = planSync([userGame], ownedGames, gamesByAppId);

  assert.deepStrictEqual(plan.toCreate, []);
  assert.strictEqual(plan.toUpdate.length, 1);
  assert.strictEqual(plan.toUpdate[0].userGame, userGame);
  assert.deepStrictEqual(plan.toUpdate[0].ownerships, [
    { _id: "own-switch", platform: "switch", source: "manual", steamAppId: undefined, playtimeMinutes: 30, lastPlayedAt: undefined },
    steamOwnership(570, 150, PLAYED_AT),
  ]);
  assert.deepStrictEqual(plan.toUpdate[0].snapshots, [{ steamAppId: 570, playtimeMinutes: 150 }]);
  assert.strictEqual(userGame.status, "playing");
});

test("planSync: 시간과 마지막 플레이 시각이 그대로면 갱신도 스냅샷도 없다", () => {
  const userGame = { _id: "ug1", game: "g1", ownerships: [steamOwnership(570, 100, new Date(PLAYED_AT))] };
  const ownedGames = [{ appId: 570, name: "Dota 2", playtimeMinutes: 100, lastPlayedAt: PLAYED_AT }];
  const gamesByAppId = makeGamesByAppId([{ appId: 570, game: { _id: "g1" } }]);

  const plan = planSync([userGame], ownedGames, gamesByAppId);

  assert.deepStrictEqual(plan, { toCreate: [], toUpdate: [] });
});

test("planSync: 마지막 플레이 시각만 바뀌면 갱신하지만 스냅샷은 남기지 않는다", () => {
  const userGame = { _id: "ug1", game: "g1", ownerships: [steamOwnership(570, 100, undefined)] };
  const ownedGames = [{ appId: 570, name: "Dota 2", playtimeMinutes: 100, lastPlayedAt: PLAYED_AT }];
  const gamesByAppId = makeGamesByAppId([{ appId: 570, game: { _id: "g1" } }]);

  const plan = planSync([userGame], ownedGames, gamesByAppId);

  assert.strictEqual(plan.toUpdate.length, 1);
  assert.deepStrictEqual(plan.toUpdate[0].snapshots, []);
});

test("planSync: 수동으로 등록한 steam 원소는 Steam 출처 원소로 교체한다", () => {
  const userGame = {
    _id: "ug1",
    game: "g1",
    ownerships: [{ _id: "own-manual", platform: "steam", source: "manual", playtimeMinutes: 0 }],
  };
  const ownedGames = [{ appId: 570, name: "Dota 2", playtimeMinutes: 40 }];
  const gamesByAppId = makeGamesByAppId([{ appId: 570, game: { _id: "g1" } }]);

  const plan = planSync([userGame], ownedGames, gamesByAppId);

  assert.deepStrictEqual(plan.toUpdate[0].ownerships, [
    { platform: "steam", source: "steam", steamAppId: 570, playtimeMinutes: 40, lastPlayedAt: undefined },
  ]);
  assert.deepStrictEqual(plan.toUpdate[0].snapshots, [{ steamAppId: 570, playtimeMinutes: 40 }]);
});

test("planSync: appid 2개가 같은 게임이면 항목 하나에 Steam 원소를 appid마다 둔다", () => {
  const ownedGames = [
    { appId: 1364780, name: "Street Fighter 6", playtimeMinutes: 300 },
    { appId: 1952120, name: "Street Fighter 6 Open Beta", playtimeMinutes: 20 },
  ];
  const game = { _id: "g1" };
  const gamesByAppId = makeGamesByAppId([
    { appId: 1364780, game },
    { appId: 1952120, game },
  ]);

  const plan = planSync([], ownedGames, gamesByAppId);

  assert.strictEqual(plan.toCreate.length, 1);
  const steamAppIds = plan.toCreate[0].ownerships.map((ownership) => ownership.steamAppId);
  assert.deepStrictEqual(steamAppIds, [1364780, 1952120]);
  assert.strictEqual(plan.toCreate[0].snapshots.length, 2);
});

test("planSync: 같은 게임의 두 번째 appid가 나중에 생기면 원소만 더한다", () => {
  const userGame = { _id: "ug1", game: "g1", ownerships: [steamOwnership(1364780, 300, undefined)] };
  const ownedGames = [
    { appId: 1364780, name: "Street Fighter 6", playtimeMinutes: 300 },
    { appId: 1952120, name: "Street Fighter 6 Open Beta", playtimeMinutes: 20 },
  ];
  const game = { _id: "g1" };
  const gamesByAppId = makeGamesByAppId([
    { appId: 1364780, game },
    { appId: 1952120, game },
  ]);

  const plan = planSync([userGame], ownedGames, gamesByAppId);

  assert.strictEqual(plan.toUpdate[0].ownerships.length, 2);
  assert.deepStrictEqual(plan.toUpdate[0].snapshots, [{ steamAppId: 1952120, playtimeMinutes: 20 }]);
});

test("planSync: Steam 목록에서 사라진 게임과 원소는 지우지 않는다", () => {
  const goneUserGame = { _id: "ug-gone", game: "g-gone", ownerships: [steamOwnership(999, 50, undefined)] };
  const userGame = {
    _id: "ug1",
    game: "g1",
    ownerships: [steamOwnership(1364780, 300, undefined), steamOwnership(1952120, 20, undefined)],
  };
  const ownedGames = [{ appId: 1364780, name: "Street Fighter 6", playtimeMinutes: 360 }];
  const gamesByAppId = makeGamesByAppId([{ appId: 1364780, game: { _id: "g1" } }]);

  const plan = planSync([goneUserGame, userGame], ownedGames, gamesByAppId);

  assert.deepStrictEqual(plan.toCreate, []);
  assert.strictEqual(plan.toUpdate.length, 1);
  assert.strictEqual(plan.toUpdate[0].userGame, userGame);
  assert.deepStrictEqual(plan.toUpdate[0].ownerships, [
    steamOwnership(1364780, 360, undefined),
    steamOwnership(1952120, 20, undefined),
  ]);
});

test("매칭 실패 수: metadataSource가 steam인 게임만 센다", () => {
  const gamesByAppId = makeGamesByAppId([
    { appId: 570, game: { _id: "g1", metadataSource: "igdb" } },
    { appId: 431960, game: { _id: "g2", metadataSource: "steam" } },
    { appId: 1, game: { _id: "g3", metadataSource: "steam" } },
  ]);

  assert.strictEqual(countUnmatchedGames(gamesByAppId), 2);
});

test("자동 동기화: 연결돼 있고 24시간이 지났거나 기록이 없을 때만 시작한다", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const hoursAgo = (hours) => new Date(now.getTime() - hours * 60 * 60 * 1000);

  assert.strictEqual(needsAutoSync(undefined, now), false);
  assert.strictEqual(needsAutoSync({ steamId: "1" }, now), true);
  assert.strictEqual(needsAutoSync({ steamId: "1", lastSyncedAt: hoursAgo(25) }, now), true);
  assert.strictEqual(needsAutoSync({ steamId: "1", lastSyncedAt: hoursAgo(1) }, now), false);
});
