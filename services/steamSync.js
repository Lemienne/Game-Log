const User = require("../models/User");
const UserGame = require("../models/UserGame");
const PlaytimeSnapshot = require("../models/PlaytimeSnapshot");
const steamClient = require("./steamClient");
const gameCatalog = require("./gameCatalog");

const STEAM_PLATFORM = "steam";
const STEAM_SOURCE = "steam";
const MANUAL_SOURCE = "manual";
const NEW_GAME_STATUS = "none";
const STEAM_METADATA_SOURCE = "steam";
const LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5분이 지난 잠금은 무효로 본다
const AUTO_SYNC_INTERVAL_HOURS = 24;
const AUTO_SYNC_INTERVAL_MS = AUTO_SYNC_INTERVAL_HOURS * 60 * 60 * 1000;

const OK_STATUS = "ok";
const PRIVATE_OR_EMPTY_STATUS = "private_or_empty";
const ERROR_STATUS = "error";
const ALREADY_RUNNING_STATUS = "already_running"; // DB에 기록하지 않는 결과

function buildResult(status, added, updated, unmatched) {
  return { status, added, updated, unmatched };
}

// 두 날짜가 같은 시각인지 비교한다. 둘 다 없어도 같다고 본다
function isSameDate(first, second) {
  if (!first && !second) {
    return true;
  }
  if (!first || !second) {
    return false;
  }
  return first.getTime() === second.getTime();
}

// 보유 게임 하나로 Steam 출처 보유 원소를 만든다
function toSteamOwnership(ownedGame) {
  return {
    platform: STEAM_PLATFORM,
    source: STEAM_SOURCE,
    steamAppId: ownedGame.appId,
    playtimeMinutes: ownedGame.playtimeMinutes,
    lastPlayedAt: ownedGame.lastPlayedAt,
  };
}

function toSnapshot(ownedGame) {
  return { steamAppId: ownedGame.appId, playtimeMinutes: ownedGame.playtimeMinutes };
}

// 기존 보유 원소를 평범한 객체로 복사한다. _id를 남겨 같은 원소로 저장되게 한다
function copyOwnership(ownership) {
  return {
    _id: ownership._id,
    platform: ownership.platform,
    source: ownership.source,
    steamAppId: ownership.steamAppId,
    playtimeMinutes: ownership.playtimeMinutes,
    lastPlayedAt: ownership.lastPlayedAt,
  };
}

// Steam을 연결하기 전에 플랫폼 steam으로 직접 등록한 원소인지 확인한다
function isManualSteamOwnership(ownership) {
  return ownership.source === MANUAL_SOURCE && ownership.platform === STEAM_PLATFORM;
}

// 보유 게임을 Game별로 묶는다. appid 2개가 같은 Game에 걸리면 한 묶음에 들어간다
function groupOwnedGamesByGame(ownedGames, gamesByAppId) {
  const groups = new Map();
  for (const ownedGame of ownedGames) {
    const game = gamesByAppId.get(ownedGame.appId);
    if (!game) {
      continue;
    }

    const gameKey = String(game._id);
    if (!groups.has(gameKey)) {
      groups.set(gameKey, { gameId: game._id, ownedGames: [] });
    }
    groups.get(gameKey).ownedGames.push(ownedGame);
  }
  return groups;
}

// 라이브러리에 없던 게임의 새 항목 내용을 만든다
function planNewUserGame(group) {
  const ownerships = [];
  const snapshots = [];
  for (const ownedGame of group.ownedGames) {
    ownerships.push(toSteamOwnership(ownedGame));
    snapshots.push(toSnapshot(ownedGame));
  }
  return { gameId: group.gameId, ownerships, snapshots };
}

// 기존 항목의 새 보유 원소 목록을 만든다. 바뀐 것이 없으면 null
function planExistingUserGame(userGame, ownedGames) {
  const ownedGamesByAppId = new Map();
  for (const ownedGame of ownedGames) {
    ownedGamesByAppId.set(ownedGame.appId, ownedGame);
  }

  const ownerships = [];
  const snapshots = [];
  const handledAppIds = [];
  let isChanged = false;

  for (const ownership of userGame.ownerships) {
    // 수동 steam 원소는 Steam 출처 원소로 교체하므로 빼낸다
    if (isManualSteamOwnership(ownership)) {
      isChanged = true;
      continue;
    }

    let ownedGame;
    if (ownership.source === STEAM_SOURCE) {
      ownedGame = ownedGamesByAppId.get(ownership.steamAppId);
    }
    // 수동 원소와 이번 목록에 없는 Steam 원소는 그대로 둔다
    if (!ownedGame) {
      ownerships.push(copyOwnership(ownership));
      continue;
    }

    const updatedOwnership = copyOwnership(ownership);
    updatedOwnership.playtimeMinutes = ownedGame.playtimeMinutes;
    updatedOwnership.lastPlayedAt = ownedGame.lastPlayedAt;
    ownerships.push(updatedOwnership);
    handledAppIds.push(ownedGame.appId);

    if (ownership.playtimeMinutes !== ownedGame.playtimeMinutes) {
      snapshots.push(toSnapshot(ownedGame));
      isChanged = true;
    }
    if (!isSameDate(ownership.lastPlayedAt, ownedGame.lastPlayedAt)) {
      isChanged = true;
    }
  }

  // 아직 원소가 없는 appid는 새 Steam 원소로 더한다
  for (const ownedGame of ownedGames) {
    if (!handledAppIds.includes(ownedGame.appId)) {
      ownerships.push(toSteamOwnership(ownedGame));
      snapshots.push(toSnapshot(ownedGame));
      isChanged = true;
    }
  }

  if (!isChanged) {
    return null;
  }
  return { userGame, ownerships, snapshots };
}

// DB 없이 무엇을 만들고 무엇을 고칠지만 계산한다
function planSync(userGames, ownedGames, gamesByAppId) {
  const userGamesByGame = new Map();
  for (const userGame of userGames) {
    userGamesByGame.set(String(userGame.game), userGame);
  }

  const toCreate = [];
  const toUpdate = [];
  const groups = groupOwnedGamesByGame(ownedGames, gamesByAppId);
  for (const [gameKey, group] of groups) {
    const userGame = userGamesByGame.get(gameKey);
    if (!userGame) {
      toCreate.push(planNewUserGame(group));
      continue;
    }

    const update = planExistingUserGame(userGame, group.ownedGames);
    if (update) {
      toUpdate.push(update);
    }
  }
  return { toCreate, toUpdate };
}

// 이번 목록에서 IGDB와 매칭되지 않은 게임 수를 센다
function countUnmatchedGames(gamesByAppId) {
  const unmatchedGameKeys = [];
  for (const game of gamesByAppId.values()) {
    const gameKey = String(game._id);
    if (game.metadataSource === STEAM_METADATA_SOURCE && !unmatchedGameKeys.includes(gameKey)) {
      unmatchedGameKeys.push(gameKey);
    }
  }
  return unmatchedGameKeys.length;
}

// 잠금이 없거나 5분이 지났을 때만 잠금을 건다. 잠금을 못 얻으면 null
function acquireLock(userId) {
  const now = new Date();
  const expiredBefore = new Date(now.getTime() - LOCK_TIMEOUT_MS);
  return User.findOneAndUpdate(
    {
      _id: userId,
      "steam.steamId": { $type: "string" },
      $or: [{ "steam.syncStartedAt": null }, { "steam.syncStartedAt": { $lt: expiredBefore } }],
    },
    { $set: { "steam.syncStartedAt": now } },
    { returnDocument: "after" }
  );
}

// 결과를 기록하고 잠금을 지운다. 실패한 동기화는 마지막 동기화 시각과 건수를 바꾸지 않는다
async function recordResult(userId, result) {
  const update = {
    $set: { "steam.lastSyncStatus": result.status },
    $unset: { "steam.syncStartedAt": 1 },
  };
  if (result.status !== ERROR_STATUS) {
    update.$set["steam.lastSyncedAt"] = new Date();
    update.$set["steam.lastSyncSummary"] = {
      added: result.added,
      updated: result.updated,
      unmatched: result.unmatched,
    };
  }

  // 동기화 중에 연결을 해제했으면 steam 필드를 다시 만들지 않는다
  await User.updateOne({ _id: userId, "steam.steamId": { $type: "string" } }, update);
}

// 이번 목록에 걸린 게임의 기존 항목을 한 번에 찾는다
function findUserGames(userId, gamesByAppId) {
  const gameIds = [];
  for (const game of gamesByAppId.values()) {
    gameIds.push(game._id);
  }
  return UserGame.find({ user: userId, game: { $in: gameIds } });
}

function addSnapshotDocs(snapshotDocs, userId, userGameId, snapshots) {
  for (const snapshot of snapshots) {
    snapshotDocs.push({
      user: userId,
      userGame: userGameId,
      steamAppId: snapshot.steamAppId,
      playtimeMinutes: snapshot.playtimeMinutes,
    });
  }
}

// 계획대로 항목을 만들고 고친 뒤 항목과 스냅샷을 각각 한 번에 저장한다
async function applyPlan(userId, plan) {
  const userGames = [];
  const snapshotDocs = [];

  for (const item of plan.toCreate) {
    const userGame = new UserGame({
      user: userId,
      game: item.gameId,
      status: NEW_GAME_STATUS,
      ownerships: item.ownerships,
    });
    userGames.push(userGame);
    addSnapshotDocs(snapshotDocs, userId, userGame._id, item.snapshots);
  }

  for (const item of plan.toUpdate) {
    item.userGame.ownerships = item.ownerships;
    userGames.push(item.userGame);
    addSnapshotDocs(snapshotDocs, userId, item.userGame._id, item.snapshots);
  }

  // bulkSave는 새 문서는 insert, 고친 문서는 update로 한 번에 보낸다. save()처럼 합계 훅과 검증도 실행한다
  if (userGames.length > 0) {
    await UserGame.bulkSave(userGames);
  }
  if (snapshotDocs.length > 0) {
    await PlaytimeSnapshot.insertMany(snapshotDocs);
  }
}

// 잠금을 얻은 뒤의 동기화 본문. Steam이나 IGDB가 실패하면 오류를 던진다
async function runSync(user) {
  const ownedGames = await steamClient.getOwnedGames(user.steam.steamId);
  if (ownedGames.length === 0) {
    return buildResult(PRIVATE_OR_EMPTY_STATUS, 0, 0, 0);
  }

  const gamesByAppId = await gameCatalog.getBySteamApps(ownedGames);
  const userGames = await findUserGames(user._id, gamesByAppId);
  const plan = planSync(userGames, ownedGames, gamesByAppId);
  await applyPlan(user._id, plan);

  const unmatched = countUnmatchedGames(gamesByAppId);
  return buildResult(OK_STATUS, plan.toCreate.length, plan.toUpdate.length, unmatched);
}

// Steam 보유 게임과 플레이 시간을 라이브러리에 반영하고 { status, added, updated, unmatched }를 돌려준다
async function syncUser(userId) {
  const user = await acquireLock(userId);
  if (!user) {
    return buildResult(ALREADY_RUNNING_STATUS, 0, 0, 0);
  }

  let result;
  try {
    result = await runSync(user);
  } catch (error) {
    console.error("Steam 동기화 실패: " + error.message);
    result = buildResult(ERROR_STATUS, 0, 0, 0);
  }

  await recordResult(userId, result);
  return result;
}

// Steam이 연결돼 있고 마지막 동기화가 없거나 24시간보다 오래됐으면 true
function needsAutoSync(steam, now) {
  if (!steam) {
    return false;
  }
  if (!steam.lastSyncedAt) {
    return true;
  }
  return now.getTime() - steam.lastSyncedAt.getTime() > AUTO_SYNC_INTERVAL_MS;
}

module.exports = { syncUser, planSync, countUnmatchedGames, needsAutoSync, AUTO_SYNC_INTERVAL_HOURS };
