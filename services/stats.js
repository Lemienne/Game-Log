const mongoose = require("mongoose");
const UserGame = require("../models/UserGame");
const Game = require("../models/Game");
const { PLATFORM_LABELS } = require("../config/constants");

const WISHLIST_STATUS = "wishlist";
const COMPLETED_STATUS = "completed";
const UNCATEGORIZED_GENRE = "미분류";
const NO_LABELS = {}; // 장르는 이름을 그대로 보여 준다

// 집계에서는 Mongoose가 문자열을 ObjectId로 바꾸지 않는다.
function toObjectId(userId) {
  return new mongoose.Types.ObjectId(String(userId));
}

// 상태·100% 완료 여부별로 묶인 결과를 화면에 쓸 합계로 바꾼다
function buildSummary(rows) {
  const summary = { playtimeMinutes: 0, owned: 0, completed: 0, fullyCompleted: 0 };
  for (const row of rows) {
    summary.playtimeMinutes += row.playtimeMinutes;
    summary.owned += row.gameCount;
    if (row._id.status === COMPLETED_STATUS) {
      summary.completed += row.gameCount;
    }
    if (row._id.isFullyCompleted === true) {
      summary.fullyCompleted += row.gameCount;
    }
  }
  return summary;
}

// 소수 첫째 자리까지 반올림한 비율. 전체가 0이면 0
function toPercent(gameCount, totalCount) {
  if (totalCount === 0) {
    return 0;
  }
  const roundedPermille = Math.round(gameCount * 1000 / totalCount);
  return roundedPermille / 10;
}

// 화면에 보여 줄 이름. 이름표에 없으면 값을 그대로 쓴다
function toLabel(value, labels) {
  if (Object.hasOwn(labels, value)) {
    return labels[value];
  }
  return value;
}

// 집계 결과 [{ _id, gameCount }]를 화면용 [{ label, gameCount, percent }]로 바꾼다
function toDistribution(rows, labels) {
  let totalCount = 0;
  for (const row of rows) {
    totalCount += row.gameCount;
  }

  const distribution = [];
  for (const row of rows) {
    distribution.push({
      label: toLabel(row._id, labels),
      gameCount: row.gameCount,
      percent: toPercent(row.gameCount, totalCount),
    });
  }
  return distribution;
}

// 누적 플레이 시간과 보유·완료·100% 완료 게임 수
async function getSummary(userId) {
  const user = toObjectId(userId);
  const rows = await UserGame.aggregate([
    // 이 사용자의 보유 게임만 남긴다 (위시리스트 제외)
    { $match: { user, status: { $ne: WISHLIST_STATUS } } },
    // 상태와 100% 완료 여부가 같은 게임끼리 묶어 개수와 플레이 시간을 더한다
    {
      $group: {
        _id: { status: "$status", isFullyCompleted: "$isFullyCompleted" },
        gameCount: { $sum: 1 },
        playtimeMinutes: { $sum: "$totalPlaytimeMinutes" },
      },
    },
  ]);
  return buildSummary(rows);
}

// 장르별 게임 수. 장르가 없는 게임은 "미분류"로 센다
async function getGenreBreakdown(userId) {
  const user = toObjectId(userId);
  const rows = await UserGame.aggregate([
    // 이 사용자의 보유 게임만 남긴다 (위시리스트 제외)
    { $match: { user, status: { $ne: WISHLIST_STATUS } } },
    // 게임 문서를 붙인다 (장르는 Game에만 있다)
    {
      $lookup: {
        from: Game.collection.name,
        localField: "game",
        foreignField: "_id",
        as: "gameInfo",
      },
    },
    // 붙인 게임 문서를 배열에서 꺼낸다
    { $unwind: { path: "$gameInfo", preserveNullAndEmptyArrays: true } },
    // 장르를 하나씩 펼친다. 장르가 없는 게임도 남긴다
    { $unwind: { path: "$gameInfo.genres", preserveNullAndEmptyArrays: true } },
    // 장르가 없으면 "미분류"로 바꾼다
    { $project: { genre: { $ifNull: ["$gameInfo.genres", UNCATEGORIZED_GENRE] } } },
    // 한 게임에 같은 장르가 여러 번 있어도 한 번만 센다
    { $group: { _id: { userGame: "$_id", genre: "$genre" } } },
    // 장르별 게임 수를 센다
    { $group: { _id: "$_id.genre", gameCount: { $sum: 1 } } },
    // 게임 수가 많은 순서, 같으면 장르 이름순
    { $sort: { gameCount: -1, _id: 1 } },
  ]);
  return toDistribution(rows, NO_LABELS);
}

// 플랫폼별 게임 수
async function getPlatformBreakdown(userId) {
  const user = toObjectId(userId);
  const rows = await UserGame.aggregate([
    // 이 사용자의 보유 게임만 남긴다 (위시리스트 제외)
    { $match: { user, status: { $ne: WISHLIST_STATUS } } },
    // 보유 정보를 하나씩 펼친다
    { $unwind: "$ownerships" },
    // 한 게임에 같은 플랫폼 보유 정보가 여러 개여도 한 번만 센다
    { $group: { _id: { userGame: "$_id", platform: "$ownerships.platform" } } },
    // 플랫폼별 게임 수를 센다
    { $group: { _id: "$_id.platform", gameCount: { $sum: 1 } } },
    // 게임 수가 많은 순서, 같으면 플랫폼 값순
    { $sort: { gameCount: -1, _id: 1 } },
  ]);
  return toDistribution(rows, PLATFORM_LABELS);
}

module.exports = { getSummary, getGenreBreakdown, getPlatformBreakdown };
