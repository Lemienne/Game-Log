const createError = require("http-errors");

const Game = require("../models/Game");
const UserGame = require("../models/UserGame");
const gameCatalog = require("../services/gameCatalog");
const { STATUSES, STATUS_LABELS, PLATFORMS, PLATFORM_LABELS } = require("../config/constants");

const IGDB_ERROR_STATUS = 502;
const GAME_NOT_FOUND_MESSAGE = "게임을 찾을 수 없습니다.";
const NO_INFO_TEXT = "정보 없음";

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
  const game = await gameCatalog.refreshIfStale(cachedGame);
  const userGame = await UserGame.findOne({ user: req.user._id, game: game._id });

  const { statusOptions, platformOptions } = buildAddFormOptions();

  res.render("games/show", {
    title: game.title,
    headerBack: "/library",
    showSearch: true,
    game: buildGameDetail(game),
    myEntry: buildMyEntry(userGame),
    statusOptions,
    platformOptions,
    defaultStatus: "none",
  });
}

module.exports = {
  openFromIgdb,
  show,
};
