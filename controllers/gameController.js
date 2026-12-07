const createError = require("http-errors");

const Game = require("../models/Game");
const UserGame = require("../models/UserGame");
const JournalEntry = require("../models/JournalEntry");
const gameCatalog = require("../services/gameCatalog");
const journalController = require("./journalController");
const goalController = require("./goalController");
const reviewController = require("./reviewController");
const { STATUSES, STATUS_LABELS, PLATFORMS, PLATFORM_LABELS } = require("../config/constants");

const IGDB_ERROR_STATUS = 502;
const GAME_NOT_FOUND_MESSAGE = "게임을 찾을 수 없습니다.";
const NO_INFO_TEXT = "정보 없음";

// 상세 화면의 "내 기록" 탭. 값은 views/games/tabs/ 아래 파일 이름과 같다
const TABS = [
  { value: "journal", label: "일지" },
  { value: "goals", label: "목표" },
  { value: "review", label: "리뷰" },
];
const DEFAULT_TAB = "journal";

// 출시일을 "2017년 2월 24일" 형태로 바꾼다. IGDB 날짜는 UTC 기준이다
function formatReleaseDate(date) {
  if (!date) {
    return "출시일 미정";
  }
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  return year + "년 " + month + "월 " + day + "일";
}

// 플레이 시간(분)을 "3시간 20분" 형태로 바꾼다
function formatPlaytime(minutes) {
  if (minutes === 0) {
    return "아직 플레이하지 않음";
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours === 0) {
    return restMinutes + "분";
  }
  if (restMinutes === 0) {
    return hours + "시간";
  }
  return hours + "시간 " + restMinutes + "분";
}

// 이름 목록을 쉼표로 잇는다. 비어 있으면 "정보 없음"
function joinNames(names) {
  if (names.length === 0) {
    return NO_INFO_TEXT;
  }
  return names.join(", ");
}

// 상세 화면에 보여 줄 게임 정보를 만든다
function buildGameDetail(game) {
  return {
    id: game._id.toString(),
    title: game.title,
    coverUrl: gameCatalog.getCoverUrl(game, "cover_big"),
    summary: game.summary || null,
    releaseDateText: formatReleaseDate(game.firstReleaseDate),
    genresText: joinNames(game.genres),
    platformsText: joinNames(game.platforms),
    developersText: game.developers.length > 0 ? game.developers.join(", ") : null,
    publishersText: game.publishers.length > 0 ? game.publishers.join(", ") : null,
  };
}

// 내 라이브러리 항목을 화면용 값으로 바꾼다. 항목이 없으면 null
function buildMyEntry(userGame) {
  if (!userGame) {
    return null;
  }

  const platformLabels = [];
  for (const ownership of userGame.ownerships) {
    platformLabels.push(PLATFORM_LABELS[ownership.platform]);
  }

  return {
    id: userGame._id.toString(),
    editHref: "/library/" + userGame._id + "/edit",
    statusLabel: STATUS_LABELS[userGame.status],
    platformsText: platformLabels.length > 0 ? platformLabels.join(", ") : "없음",
    playtimeText: formatPlaytime(userGame.totalPlaytimeMinutes),
  };
}

// 라이브러리 추가 폼의 상태·플랫폼 선택지를 만든다
function buildAddFormOptions() {
  const statusOptions = [];
  for (const status of STATUSES) {
    statusOptions.push({ value: status, label: STATUS_LABELS[status] });
  }

  const platformOptions = [{ value: "", label: "선택 안 함" }];
  for (const platform of PLATFORMS) {
    platformOptions.push({ value: platform, label: PLATFORM_LABELS[platform] });
  }

  return { statusOptions, platformOptions };
}

// 쿼리의 tab 값을 읽는다. 모르는 값이면 일지 탭으로 본다
function readTab(value) {
  for (const tab of TABS) {
    if (tab.value === value) {
      return tab.value;
    }
  }
  return DEFAULT_TAB;
}

function buildTabLinks(gameId, currentTab) {
  const links = [];
  for (const tab of TABS) {
    links.push({
      label: tab.label,
      href: "/games/" + gameId + "?tab=" + tab.value + "#records",
      isCurrent: tab.value === currentTab,
    });
  }
  return links;
}

// 고른 탭에 보여 줄 값을 만든다. 탭마다 필요한 조회만 한다
async function buildTabData(tab, userGame) {
  if (tab === "journal") {
    const entries = await JournalEntry.find({ user: userGame.user, userGame: userGame._id })
      .sort({ playedOn: -1, createdAt: -1 });
    return {
      formAction: "/library/" + userGame._id + "/journal",
      values: { title: "", body: "", playedOn: journalController.getTodayText() },
      entries: journalController.buildEntryItems(entries),
    };
  }
  if (tab === "goals") {
    return goalController.buildGoalTab(userGame);
  }
  return reviewController.buildReviewTab(userGame);
}

// 검색 결과에서 고른 게임의 Game 캐시를 만들고 상세 화면으로 보낸다
async function openFromIgdb(req, res) {
  const igdbId = req.params.igdbId;

  let game;
  try {
    game = await gameCatalog.getByIgdbId(igdbId);
  } catch (error) {
    // IGDB 장애면 검색 화면으로 돌려보내고 안내 문구를 띄운다
    if (error.status !== IGDB_ERROR_STATUS) {
      throw error;
    }
    req.session.flash = error.message;
    return res.redirect("/search");
  }

  res.redirect("/games/" + game._id);
}

async function show(req, res) {
  const gameId = req.params.id;

  const cachedGame = await Game.findById(gameId);
  if (!cachedGame) {
    throw createError(404, GAME_NOT_FOUND_MESSAGE);
  }
  const { game, refreshFailed } = await gameCatalog.refreshIfStale(cachedGame);
  const userGame = await UserGame.findOne({ user: req.user._id, game: game._id });

  const { statusOptions, platformOptions } = buildAddFormOptions();

  // 내 기록(일지·목표·리뷰)은 라이브러리에 있는 게임에만 보여 준다
  const tab = readTab(req.query.tab);
  let tabData = {};
  if (userGame) {
    tabData = await buildTabData(tab, userGame);
  }

  // 공개 리뷰는 라이브러리에 없는 게임에서도 보여 준다
  const publicReviews = await reviewController.buildPublicReviewSection(game._id, req.user._id);

  res.render("games/show", {
    title: game.title,
    headerBack: "/library",
    showSearch: true,
    game: buildGameDetail(game),
    showingCachedGame: refreshFailed,
    myEntry: buildMyEntry(userGame),
    statusOptions,
    platformOptions,
    defaultStatus: "none",
    tab,
    tabLinks: buildTabLinks(game._id, tab),
    tabData,
    publicReviews,
  });
}

module.exports = {
  openFromIgdb,
  show,
};
