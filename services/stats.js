const mongoose = require("mongoose");
const UserGame = require("../models/UserGame");
const Game = require("../models/Game");
const { PLATFORM_LABELS } = require("../config/constants");

function countByLabel(idExpression) {
  return [
    { $group: { _id: idExpression, gameCount: { $sum: 1 } } },
    { $sort: { gameCount: -1, _id: 1 } },
  ];
}

function distribution(rows, labels = {}) {
  const total = rows.reduce((sum, row) => sum + row.gameCount, 0);
  return rows.map((row) => ({
    label: Object.hasOwn(labels, row._id) ? labels[row._id] : row._id,
    gameCount: row.gameCount,
    percent: total ? Math.round(row.gameCount * 1000 / total) / 10 : 0,
  }));
}

async function getSummary(userId) {
  // 집계에서는 Mongoose가 문자열을 ObjectId로 바꾸지 않는다.
  const user = new mongoose.Types.ObjectId(String(userId));
  const [result] = await UserGame.aggregate([
    { $match: { user, status: { $ne: "wishlist" } } },
    { $facet: {
      totals: [{ $group: {
        _id: null,
        playtimeMinutes: { $sum: "$totalPlaytimeMinutes" },
        owned: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
        fullyCompleted: { $sum: { $cond: [{ $eq: ["$isFullyCompleted", true] }, 1, 0] } },
      } }],
      genres: [
        { $lookup: { from: Game.collection.name, localField: "game", foreignField: "_id", as: "gameInfo" } },
        { $project: { genres: { $setUnion: [{ $ifNull: [{ $first: "$gameInfo.genres" }, []] }, []] } } },
        { $project: { genres: { $cond: [{ $gt: [{ $size: "$genres" }, 0] }, "$genres", ["미분류"]] } } },
        { $unwind: "$genres" },
        ...countByLabel("$genres"),
      ],
      platforms: [
        // 게임 하나에 같은 플랫폼의 앱이 여러 개 있어도 한 번만 센다.
        { $project: { platforms: { $setUnion: ["$ownerships.platform", []] } } },
        { $unwind: "$platforms" },
        ...countByLabel("$platforms"),
      ],
    } },
  ]);
  const { playtimeMinutes = 0, owned = 0, completed = 0, fullyCompleted = 0 } = result?.totals[0] || {};
  return {
    playtimeMinutes, owned, completed, fullyCompleted,
    genres: distribution(result?.genres || []),
    platforms: distribution(result?.platforms || [], PLATFORM_LABELS),
  };
}

module.exports = { getSummary };
