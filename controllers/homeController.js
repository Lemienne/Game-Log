const JournalEntry = require("../models/JournalEntry");
const UserGame = require("../models/UserGame");
const { PLATFORM_LABELS } = require("../config/constants");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlaytime } = require("../services/displayFormat");
const { needsAutoSync } = require("../services/steamSync");

const HOME_LIMIT = 6;
const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });

function getGames(user, status, sort) {
  return UserGame.find({ user, status }).sort(sort).limit(HOME_LIMIT).populate("game").lean();
}

function gameCard({ game, ownerships, totalPlaytimeMinutes }) {
  const platforms = new Set(ownerships.map((item) => PLATFORM_LABELS[item.platform]).filter(Boolean));
  return {
    title: game.title,
    href: "/games/" + game._id,
    coverUrl: getCoverUrl(game, "cover_big"),
    playtimeText: totalPlaytimeMinutes ? formatPlaytime(totalPlaytimeMinutes) : "아직 플레이하지 않음",
    platformsText: [...platforms].join(" · "),
  };
}

function journalCard(entry) {
  const body = entry.body.length > 120 ? entry.body.slice(0, 120) + "…" : entry.body;
  return {
    title: entry.title,
    gameTitle: entry.game.title,
    href: "/games/" + entry.game._id + "?tab=journal#records",
    body,
    dateText: dateFormat.format(entry.playedOn),
  };
}

function steamStatus(steam) {
  if (!steam) return "Steam 계정이 연결되지 않았습니다.";
  if (steam.lastSyncStatus === "error") return "마지막 Steam 동기화가 실패했습니다.";
  if (steam.lastSyncStatus === "private_or_empty") return "Steam 보유 게임을 받지 못했습니다.";
  if (!steam.lastSyncedAt) return "아직 Steam을 동기화하지 않았습니다.";
  return "마지막 동기화 · " + dateFormat.format(steam.lastSyncedAt);
}

async function index(req, res) {
  const { _id: user, steam } = req.user;
  const [playing, queue, entries] = await Promise.all([
    getGames(user, "playing", { updatedAt: -1, _id: -1 }),
    getGames(user, "backlog", { createdAt: 1, _id: 1 }),
    JournalEntry.find({ user }).sort({ playedOn: -1, createdAt: -1, _id: -1 })
      .limit(HOME_LIMIT).populate("game").lean(),
  ]);

  res.render("index", {
    title: "GameLog",
    showSearch: true,
    autoSync: needsAutoSync(steam, new Date()),
    steamStatusText: steamStatus(steam),
    playing: playing.filter((item) => item.game).map(gameCard),
    queue: queue.filter((item) => item.game).map(gameCard),
    entries: entries.filter((item) => item.game).map(journalCard),
  });
}

module.exports = { index };
