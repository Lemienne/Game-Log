const JournalEntry = require("../models/JournalEntry");
const UserGame = require("../models/UserGame");
const { PLATFORM_LABELS } = require("../config/constants");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlaytime } = require("../services/displayFormat");
const { needsAutoSync } = require("../services/steamSync");

// 홈의 각 구역(플레이 중, 예정, 최근 일지)에 보여 줄 최대 개수
const HOME_SECTION_ITEM_LIMIT = 6;
const BODY_PREVIEW_LENGTH = 120;
const COVER_SIZE = "cover_big";

const PLAYING_STATUS = "playing";
const QUEUE_STATUS = "backlog";
const SYNC_ERROR_STATUS = "error";
const SYNC_PRIVATE_OR_EMPTY_STATUS = "private_or_empty";

const NO_PLAYTIME_TEXT = "아직 플레이하지 않음";
const STEAM_NOT_LINKED_TEXT = "Steam 계정이 연결되지 않았습니다.";
const STEAM_SYNC_ERROR_TEXT = "마지막 Steam 동기화가 실패했습니다.";
const STEAM_PRIVATE_OR_EMPTY_TEXT = "Steam 보유 게임을 받지 못했습니다.";
const STEAM_NOT_SYNCED_TEXT = "아직 Steam을 동기화하지 않았습니다.";
const STEAM_LAST_SYNCED_PREFIX = "마지막 동기화 · ";

// 서버가 UTC로 돌아도 날짜는 한국 시간으로 "2026. 12. 3." 형태로 보여 준다
const KOREAN_DATE_FORMAT = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium" });

function formatDate(date) {
  return KOREAN_DATE_FORMAT.format(date);
}

// 최근에 바뀐 플레이 중 게임부터 가져온다
async function findPlayingGames(userId) {
  const userGames = await UserGame.find({ user: userId, status: PLAYING_STATUS })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(HOME_SECTION_ITEM_LIMIT)
    .populate("game")
    .lean();
  return userGames;
}

// 예정 게임은 먼저 담은 것부터 가져온다
async function findQueueGames(userId) {
  const userGames = await UserGame.find({ user: userId, status: QUEUE_STATUS })
    .sort({ createdAt: 1, _id: 1 })
    .limit(HOME_SECTION_ITEM_LIMIT)
    .populate("game")
    .lean();
  return userGames;
}

// 플레이 날짜가 최근인 일지부터 가져온다. 같은 날이면 나중에 쓴 일지가 먼저
async function findRecentEntries(userId) {
  const entries = await JournalEntry.find({ user: userId })
    .sort({ playedOn: -1, createdAt: -1, _id: -1 })
    .limit(HOME_SECTION_ITEM_LIMIT)
    .populate("game")
    .lean();
  return entries;
}

// 보유 플랫폼 이름을 겹치지 않게 " · "로 잇는다
function formatPlatforms(ownerships) {
  const labels = [];
  for (const ownership of ownerships) {
    const label = PLATFORM_LABELS[ownership.platform];
    if (label && !labels.includes(label)) {
      labels.push(label);
    }
  }
  return labels.join(" · ");
}

// 플레이 시간이 없으면 안내 문구를, 있으면 "12시간 30분" 형태를 돌려준다
function formatTotalPlaytime(minutes) {
  if (!minutes) {
    return NO_PLAYTIME_TEXT;
  }
  return formatPlaytime(minutes);
}

// 예정 카드에 한 줄로 보여 줄 "플랫폼 · 플레이 시간" 문구를 만든다
function buildMetaText(platformsText, playtimeText) {
  if (platformsText === "") {
    return playtimeText;
  }
  return platformsText + " · " + playtimeText;
}

// 라이브러리 항목을 게임 카드에 바로 출력할 값으로 바꾼다
function toGameCard(userGame) {
  const game = userGame.game;
  const platformsText = formatPlatforms(userGame.ownerships);
  const playtimeText = formatTotalPlaytime(userGame.totalPlaytimeMinutes);

  return {
    title: game.title,
    href: "/games/" + game._id,
    coverUrl: getCoverUrl(game, COVER_SIZE),
    playtimeText,
    metaText: buildMetaText(platformsText, playtimeText),
  };
}

// 연결된 게임이 지워진 항목은 화면에 그릴 수 없으므로 빼고 카드로 바꾼다
function toGameCards(userGames) {
  const cards = [];
  for (const userGame of userGames) {
    if (userGame.game) {
      cards.push(toGameCard(userGame));
    }
  }
  return cards;
}

// 일지 본문이 길면 앞부분만 잘라 "…"을 붙인다
function buildBodyPreview(body) {
  if (body.length > BODY_PREVIEW_LENGTH) {
    return body.slice(0, BODY_PREVIEW_LENGTH) + "…";
  }
  return body;
}

function getGameRecordsHref(gameId) {
  return "/games/" + gameId + "?tab=journal#records";
}

// 일지를 일지 카드에 바로 출력할 값으로 바꾼다
function toJournalCard(entry) {
  return {
    title: entry.title,
    gameTitle: entry.game.title,
    href: getGameRecordsHref(entry.game._id),
    body: buildBodyPreview(entry.body),
    dateText: formatDate(entry.playedOn),
  };
}

// 연결된 게임이 지워진 일지는 빼고 카드로 바꾼다
function toJournalCards(entries) {
  const cards = [];
  for (const entry of entries) {
    if (entry.game) {
      cards.push(toJournalCard(entry));
    }
  }
  return cards;
}

// Steam 연결과 마지막 동기화 결과를 한 줄 문구로 만든다
function buildSteamStatusText(steam) {
  if (!steam) {
    return STEAM_NOT_LINKED_TEXT;
  }
  if (steam.lastSyncStatus === SYNC_ERROR_STATUS) {
    return STEAM_SYNC_ERROR_TEXT;
  }
  if (steam.lastSyncStatus === SYNC_PRIVATE_OR_EMPTY_STATUS) {
    return STEAM_PRIVATE_OR_EMPTY_TEXT;
  }
  if (!steam.lastSyncedAt) {
    return STEAM_NOT_SYNCED_TEXT;
  }
  return STEAM_LAST_SYNCED_PREFIX + formatDate(steam.lastSyncedAt);
}

// 홈: 플레이 중·예정 게임, 최근 일지, Steam 동기화 상태를 보여 준다
async function index(req, res) {
  const userId = req.user._id;
  const steam = req.user.steam;

  const playingGames = await findPlayingGames(userId);
  const queueGames = await findQueueGames(userId);
  const recentEntries = await findRecentEntries(userId);

  // 마지막 동기화가 오래됐으면 화면의 스크립트가 자동 동기화를 시작한다
  const autoSync = needsAutoSync(steam, new Date());

  res.render("index", {
    title: "GameLog",
    showSearch: true,
    autoSync,
    steamStatusText: buildSteamStatusText(steam),
    playing: toGameCards(playingGames),
    queue: toGameCards(queueGames),
    entries: toJournalCards(recentEntries),
  });
}

module.exports = { index };
