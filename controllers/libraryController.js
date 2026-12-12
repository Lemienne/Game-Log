const createError = require("http-errors");
const UserGame = require("../models/UserGame");
const Game = require("../models/Game");
const JournalEntry = require("../models/JournalEntry");
const Goal = require("../models/Goal");
const Review = require("../models/Review");
const PlaytimeSnapshot = require("../models/PlaytimeSnapshot");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlaytime, formatPlatformLabels } = require("../services/displayFormat");
const { STATUSES, STATUS_LABELS, PLATFORMS, PLATFORM_LABELS } = require("../config/constants");

const WISHLIST_STATUS = "wishlist";
const DEFAULT_STATUS = "none";
const STEAM_SOURCE = "steam";
const MANUAL_SOURCE = "manual";
const DEFAULT_SORT = "recent";
const COVER_SIZE = "cover_small";
const GAMES_PATH = "/library/games";
const RESET_HREF = GAMES_PATH + "?reset=1";
const BULK_STATUS_ACTION = GAMES_PATH + "/status?_method=PUT";
const FILTER_LABEL = "필터";

// 이 중 하나라도 쿼리에 있으면 저장된 조건 대신 쿼리 조건으로 목록을 보여 준다
const LIST_QUERY_KEYS = ["status", "platform", "sort", "q"];

// 보유 게임 탭에서 고를 수 있는 상태 (위시리스트 제외)
const OWNED_STATUSES = STATUSES.filter(function (status) {
  return status !== WISHLIST_STATUS;
});

const SORT_OPTIONS = [
  { value: "recent", label: "최근 추가순" },
  { value: "title", label: "제목순" },
  { value: "playtime", label: "플레이 시간순" },
];

const FILTER_EMPTY_MESSAGE = "조건에 맞는 게임이 없습니다.";
const OWNED_EMPTY_MESSAGE = "아직 라이브러리에 담은 게임이 없습니다.";
const WISHLIST_EMPTY_MESSAGE = "위시리스트에 담은 게임이 없습니다.";

const GAME_NOT_FOUND_MESSAGE = "게임을 찾을 수 없습니다.";
const ALREADY_IN_LIBRARY_MESSAGE = "이미 라이브러리에 있는 게임입니다.";
const PLATFORM_REQUIRED_MESSAGE = "플랫폼을 선택해 주세요.";
const ADDED_MESSAGE = "라이브러리에 추가했습니다.";
const UPDATED_MESSAGE = "라이브러리 항목을 저장했습니다.";
const DELETED_MESSAGE = "라이브러리에서 삭제했습니다.";
const STEAM_DELETE_BLOCKED_MESSAGE = "Steam 연결을 해제한 뒤 삭제할 수 있습니다.";
const STEAM_WISHLIST_MESSAGE = "Steam에서 가져온 게임은 위시리스트로 바꿀 수 없습니다.";
const DUPLICATE_PLATFORM_MESSAGE = "같은 플랫폼을 두 번 넣을 수 없습니다.";
const PLAYTIME_INTEGER_MESSAGE = "플레이 시간은 0 이상의 정수(분)로 입력해 주세요.";
const OWNED_PLATFORM_REQUIRED_MESSAGE = "위시리스트가 아니면 보유 플랫폼이 하나 이상 있어야 합니다.";

// 문자열이 아닌 값(객체 등)은 빈 문자열로 바꿔 쿼리 연산자 주입을 막는다
function readText(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
}

// 쿼리 값을 읽고 허용된 값만 남긴다. 모르는 값은 무시한다
function readListOptions(query) {
  const status = readText(query.status);
  const platform = readText(query.platform);
  const sort = readText(query.sort);
  const isWishlist = status === WISHLIST_STATUS;

  const sortValues = SORT_OPTIONS.map(function (option) {
    return option.value;
  });

  const options = {
    isWishlist,
    status: "",
    platform: "",
    sort: DEFAULT_SORT,
    keyword: readText(query.q),
  };
  if (OWNED_STATUSES.includes(status)) {
    options.status = status;
  }
  // 위시리스트는 보유 플랫폼이 없으므로 플랫폼 필터를 쓰지 않는다
  if (!isWishlist && PLATFORMS.includes(platform)) {
    options.platform = platform;
  }
  if (sortValues.includes(sort)) {
    options.sort = sort;
  }
  return options;
}

function buildListCondition(userId, options) {
  const condition = { user: userId };
  if (options.isWishlist) {
    condition.status = WISHLIST_STATUS;
  } else if (options.status) {
    condition.status = options.status;
  } else {
    condition.status = { $ne: WISHLIST_STATUS };
  }
  if (options.platform) {
    condition["ownerships.platform"] = options.platform;
  }
  return condition;
}

// 제목순은 Game에 있는 값이라 DB가 아니라 받아온 뒤 정렬한다
function getDatabaseSort(sort) {
  if (sort === "playtime") {
    return { totalPlaytimeMinutes: -1, createdAt: -1 };
  }
  return { createdAt: -1 };
}

// 제목에 검색어가 들어 있는 항목만 남긴다 (대소문자 구분 없음)
function filterByTitle(userGames, keyword) {
  const lowerKeyword = keyword.toLowerCase();
  const result = [];
  for (const userGame of userGames) {
    const lowerTitle = userGame.game.title.toLowerCase();
    if (lowerTitle.includes(lowerKeyword)) {
      result.push(userGame);
    }
  }
  return result;
}

function compareByTitle(first, second) {
  return first.game.title.localeCompare(second.game.title, "ko");
}

// 연결된 Game이 지워진 항목은 화면에 그릴 수 없으므로 뺀다
function removeMissingGames(userGames) {
  const result = [];
  for (const userGame of userGames) {
    if (userGame.game) {
      result.push(userGame);
    }
  }
  return result;
}

// 화면에 바로 출력할 값만 담은 항목으로 바꾼다
function toListItem(userGame) {
  const game = userGame.game;
  const isWishlist = userGame.status === WISHLIST_STATUS;

  // 플랫폼과 플레이 시간을 " · "로 이어 한 줄로 보여 준다. 위시리스트는 플레이 시간이 없다
  const details = [];
  const platformText = formatPlatformLabels(userGame.ownerships);
  if (platformText) {
    details.push(platformText);
  }
  if (!isWishlist) {
    details.push(formatPlaytime(userGame.totalPlaytimeMinutes));
  }

  return {
    id: String(userGame._id),
    href: "/games/" + game._id,
    title: game.title,
    coverUrl: getCoverUrl(game, COVER_SIZE),
    statusLabel: STATUS_LABELS[userGame.status],
    detailText: details.join(" · "),
    statusAction: "/library/" + userGame._id + "/status?_method=PUT",
    statusChoices: buildStatusChoices(userGame),
  };
}

// 행의 상태 메뉴 항목. 수정 화면과 같이 Steam 항목에는 위시리스트를 넣지 않는다
function buildStatusChoices(userGame) {
  const statusOptions = buildEditStatusOptions(getSteamOwnerships(userGame));
  const choices = [];
  for (const option of statusOptions) {
    choices.push({
      value: option.value,
      label: option.label,
      isCurrent: option.value === userGame.status,
    });
  }
  return choices;
}

function toListItems(userGames) {
  const items = [];
  for (const userGame of userGames) {
    items.push(toListItem(userGame));
  }
  return items;
}

// 쿼리의 status 값. 위시리스트 탭이면 wishlist, 보유 게임 탭이면 고른 상태(없으면 빈 값)
function getStatusParam(options) {
  if (options.isWishlist) {
    return WISHLIST_STATUS;
  }
  return options.status;
}

// 목록 조건을 모두 담은 주소를 만든다. 정렬은 항상 넣어 쿼리 없는 주소(저장된 조건)와 구분한다
function buildListHref(options, isEditing) {
  const params = new URLSearchParams();
  const status = getStatusParam(options);
  if (status) {
    params.set("status", status);
  }
  if (options.platform) {
    params.set("platform", options.platform);
  }
  if (options.keyword) {
    params.set("q", options.keyword);
  }
  params.set("sort", options.sort);
  if (isEditing) {
    params.set("edit", "1");
  }
  return GAMES_PATH + "?" + params.toString();
}

// 탭을 누르면 그 탭의 처음 조건으로 연다
function getTabHref(isWishlist) {
  const tabOptions = { isWishlist, status: "", platform: "", sort: DEFAULT_SORT, keyword: "" };
  return buildListHref(tabOptions, false);
}

// 지금 걸린 탭·필터·검색어는 그대로 두고 정렬만 바꾼 목록 주소를 만든다
function buildSortHref(options, sort) {
  const sortOptions = { ...options, sort };
  return buildListHref(sortOptions, false);
}

function buildSortLinks(options) {
  const sortLinks = [];
  for (const option of SORT_OPTIONS) {
    sortLinks.push({
      label: option.label,
      href: buildSortHref(options, option.value),
      isCurrent: option.value === options.sort,
    });
  }
  return sortLinks;
}

function getSortLabel(sort) {
  for (const option of SORT_OPTIONS) {
    if (option.value === sort) {
      return option.label;
    }
  }
  return "";
}

// 필터를 접어 두어도 무엇이 걸려 있는지 보이도록 "필터 · 플레이 중" 같은 글자를 만든다
function buildFilterSummary(options) {
  const parts = [FILTER_LABEL];
  if (options.status) {
    parts.push(STATUS_LABELS[options.status]);
  }
  if (options.platform) {
    parts.push(PLATFORM_LABELS[options.platform]);
  }
  if (options.keyword) {
    parts.push("“" + options.keyword + "”");
  }
  return parts.join(" · ");
}

function buildStatusOptions() {
  const statusOptions = [{ value: "", label: "모든 상태" }];
  for (const status of OWNED_STATUSES) {
    statusOptions.push({ value: status, label: STATUS_LABELS[status] });
  }
  return statusOptions;
}

// 편집 화면에서 한 번에 바꿀 상태 목록 (위시리스트 포함)
function buildBulkStatusOptions() {
  const statusOptions = [];
  for (const status of STATUSES) {
    statusOptions.push({ value: status, label: STATUS_LABELS[status] });
  }
  return statusOptions;
}

function buildPlatformOptions() {
  const platformOptions = [{ value: "", label: "모든 플랫폼" }];
  for (const platform of PLATFORMS) {
    platformOptions.push({ value: platform, label: PLATFORM_LABELS[platform] });
  }
  return platformOptions;
}

function hasListFilter(options) {
  return Boolean(options.status || options.platform || options.keyword);
}

// 결과가 없을 때 보여 줄 문구와 링크. 필터를 썼으면 필터를 풀도록 안내한다
function getEmptyState(options) {
  if (hasListFilter(options)) {
    return {
      message: FILTER_EMPTY_MESSAGE,
      linkHref: RESET_HREF,
      linkLabel: "조건 초기화",
    };
  }
  if (options.isWishlist) {
    return { message: WISHLIST_EMPTY_MESSAGE, linkHref: "/search", linkLabel: "게임 검색하기" };
  }
  return { message: OWNED_EMPTY_MESSAGE, linkHref: "/search", linkLabel: "게임 검색하기" };
}

async function findLibraryGames(userId, options) {
  const condition = buildListCondition(userId, options);
  const userGames = await UserGame.find(condition)
    .sort(getDatabaseSort(options.sort))
    .populate("game");

  let result = removeMissingGames(userGames);
  if (options.keyword) {
    result = filterByTitle(result, options.keyword);
  }
  if (options.sort === "title") {
    result.sort(compareByTitle);
  }
  return result;
}

function hasListQuery(query) {
  for (const key of LIST_QUERY_KEYS) {
    if (query[key] !== undefined) {
      return true;
    }
  }
  return false;
}

// 세션에 저장한 목록 조건을 꺼낸다. 값 검사는 쿼리와 같이 readListOptions가 한다
function readSavedListQuery(session) {
  const saved = session.libraryListQuery;
  if (saved && typeof saved === "object") {
    return saved;
  }
  return {};
}

// 탭·상태·플랫폼·정렬만 저장한다. 제목 검색어는 기억하지 않는다
function saveListQuery(session, options) {
  session.libraryListQuery = {
    status: getStatusParam(options),
    platform: options.platform,
    sort: options.sort,
  };
}

function clearSavedListQuery(session) {
  delete session.libraryListQuery;
}

// 쿼리에 목록 조건이 있으면 그 조건을, 없으면 저장된 조건을 쓴다
function chooseListQuery(req) {
  if (hasListQuery(req.query)) {
    return req.query;
  }
  return readSavedListQuery(req.session);
}

async function listGames(req, res) {
  // 조건 초기화: 저장된 조건을 지우고 처음 조건의 목록으로 보낸다
  if (req.query.reset !== undefined) {
    clearSavedListQuery(req.session);
    return res.redirect(GAMES_PATH);
  }
  const options = readListOptions(chooseListQuery(req));
  saveListQuery(req.session, options);
  // 편집(여러 게임 한 번에 상태 변경) 화면인지. 세션에 기억하지 않는다
  const isEditing = req.query.edit === "1";

  const userGames = await findLibraryGames(req.user._id, options);
  const items = toListItems(userGames);

  res.render("library/games", {
    title: "모든 게임",
    headerBack: "/library",
    showSearch: true,
    tabs: [
      { label: "보유 게임", href: getTabHref(false), isCurrent: !options.isWishlist },
      { label: "위시리스트", href: getTabHref(true), isCurrent: options.isWishlist },
    ],
    options,
    filterSummary: buildFilterSummary(options),
    statusOptions: buildStatusOptions(),
    platformOptions: buildPlatformOptions(),
    sortLabel: getSortLabel(options.sort),
    sortLinks: buildSortLinks(options),
    resetHref: RESET_HREF,
    returnHref: buildListHref(options, isEditing),
    isEditing,
    editHref: buildListHref(options, true),
    doneHref: buildListHref(options, false),
    bulkAction: BULK_STATUS_ACTION,
    bulkStatusOptions: buildBulkStatusOptions(),
    items,
    emptyState: getEmptyState(options),
  });
}

function getGameHref(userGame) {
  return "/games/" + userGame.game;
}

function getEditHref(userGame) {
  return "/library/" + userGame._id + "/edit";
}

// 모르는 상태 값은 기본값(미지정)으로 바꾼다
function readStatus(value) {
  const status = readText(value);
  if (STATUSES.includes(status)) {
    return status;
  }
  return DEFAULT_STATUS;
}

function readPlatform(value) {
  const platform = readText(value);
  if (PLATFORMS.includes(platform)) {
    return platform;
  }
  return "";
}

// 같은 이름을 여러 번 보내면 배열이 되므로, 문자열 하나든 배열이든 허용된 플랫폼 목록으로 바꾼다
function readPlatformList(value) {
  let values = [];
  if (typeof value === "string") {
    values = [value];
  } else if (Array.isArray(value)) {
    values = value;
  }

  const platforms = [];
  for (const item of values) {
    const platform = readPlatform(item);
    if (platform) {
      platforms.push(platform);
    }
  }
  return platforms;
}

function getPlaytimeFieldName(platform) {
  return "playtime_" + platform;
}

function getSteamOwnerships(userGame) {
  const result = [];
  for (const ownership of userGame.ownerships) {
    if (ownership.source === STEAM_SOURCE) {
      result.push(ownership);
    }
  }
  return result;
}

// 위시리스트는 보유 정보 없이, 그 밖의 상태는 고른 플랫폼 하나로 시작한다
function buildInitialOwnerships(status, platform) {
  if (status === WISHLIST_STATUS) {
    return [];
  }
  return [{ platform, source: MANUAL_SOURCE, playtimeMinutes: 0 }];
}

// 저장된 항목을 수정 폼에 채울 값으로 바꾼다
function getSavedFormValues(userGame) {
  const platforms = [];
  const playtimes = {};
  for (const platform of PLATFORMS) {
    playtimes[platform] = "";
  }
  for (const ownership of userGame.ownerships) {
    if (ownership.source === MANUAL_SOURCE) {
      platforms.push(ownership.platform);
      playtimes[ownership.platform] = String(ownership.playtimeMinutes);
    }
  }
  return {
    status: userGame.status,
    isFullyCompleted: userGame.isFullyCompleted,
    platforms,
    playtimes,
  };
}

// 수정 폼 본문을 읽는다. 플레이 시간은 사용자가 입력한 글자 그대로 둔다
function readEditForm(body) {
  const playtimes = {};
  for (const platform of PLATFORMS) {
    playtimes[platform] = readText(body[getPlaytimeFieldName(platform)]);
  }
  return {
    status: readStatus(body.status),
    isFullyCompleted: body.isFullyCompleted === "on",
    platforms: readPlatformList(body.platforms),
    playtimes,
  };
}

// 빈 칸은 0분으로 보고, 나머지는 0 이상의 정수인지 확인한다
function isPlaytimeText(text) {
  if (text === "") {
    return true;
  }
  const minutes = Number(text);
  return Number.isInteger(minutes) && minutes >= 0;
}

function toPlaytimeMinutes(text) {
  if (text === "") {
    return 0;
  }
  return Number(text);
}

// Steam 원소의 플랫폼도 이미 쓴 것으로 보고, 같은 플랫폼이 두 번 나오는지 확인한다
function hasDuplicatePlatform(platforms, steamOwnerships) {
  const usedPlatforms = [];
  for (const ownership of steamOwnerships) {
    usedPlatforms.push(ownership.platform);
  }
  for (const platform of platforms) {
    if (usedPlatforms.includes(platform)) {
      return true;
    }
    usedPlatforms.push(platform);
  }
  return false;
}

// 스키마에 없는 규칙(위시리스트, 중복 플랫폼, 정수 확인)만 검사해 문구 목록을 돌려준다
function checkEditForm(values, steamOwnerships) {
  const errors = [];
  if (values.status === WISHLIST_STATUS) {
    if (steamOwnerships.length > 0) {
      errors.push(STEAM_WISHLIST_MESSAGE);
    }
    // 위시리스트로 바꾸면 수동 플랫폼을 모두 지우므로 나머지 검사는 필요 없다
    return errors;
  }

  if (hasDuplicatePlatform(values.platforms, steamOwnerships)) {
    errors.push(DUPLICATE_PLATFORM_MESSAGE);
  }
  for (const platform of values.platforms) {
    if (!isPlaytimeText(values.playtimes[platform])) {
      errors.push(PLAYTIME_INTEGER_MESSAGE);
      break;
    }
  }
  if (values.platforms.length + steamOwnerships.length === 0) {
    errors.push(OWNED_PLATFORM_REQUIRED_MESSAGE);
  }
  return errors;
}

// 폼 값을 항목에 반영한다. Steam 원소는 그대로 두고 수동 원소만 새로 만든다
function applyEditForm(userGame, values, steamOwnerships) {
  const ownerships = [];
  for (const ownership of steamOwnerships) {
    ownerships.push(ownership);
  }
  if (values.status !== WISHLIST_STATUS) {
    for (const platform of values.platforms) {
      ownerships.push({
        platform,
        source: MANUAL_SOURCE,
        playtimeMinutes: toPlaytimeMinutes(values.playtimes[platform]),
      });
    }
  }

  userGame.status = values.status;
  userGame.isFullyCompleted = values.isFullyCompleted;
  userGame.ownerships = ownerships;
}

// 상태만 바꾼 수정 폼 값으로 update와 같은 규칙을 검사하고, 통과하면 항목에 반영한다. 걸린 규칙의 문구 목록을 돌려준다
function applyStatusChange(userGame, status) {
  const values = getSavedFormValues(userGame);
  values.status = status;
  const steamOwnerships = getSteamOwnerships(userGame);

  const errors = checkEditForm(values, steamOwnerships);
  if (errors.length === 0) {
    applyEditForm(userGame, values, steamOwnerships);
  }
  return errors;
}

// 보유 플랫폼이 없어 상태를 바꾸지 못했는지 (수정 화면에서 플랫폼을 골라야 한다)
function needsOwnedPlatform(errors) {
  return errors.includes(OWNED_PLATFORM_REQUIRED_MESSAGE);
}

function getValidationMessages(err) {
  const messages = [];
  for (const fieldError of Object.values(err.errors)) {
    messages.push(fieldError.message);
  }
  return messages;
}

// Steam 원소가 있으면 위시리스트를 고를 수 없으므로 목록에서 뺀다
function buildEditStatusOptions(steamOwnerships) {
  const statusOptions = [];
  for (const status of STATUSES) {
    if (status === WISHLIST_STATUS && steamOwnerships.length > 0) {
      continue;
    }
    statusOptions.push({ value: status, label: STATUS_LABELS[status] });
  }
  return statusOptions;
}

function buildSteamRows(steamOwnerships) {
  const rows = [];
  for (const ownership of steamOwnerships) {
    rows.push({
      label: PLATFORM_LABELS[ownership.platform],
      playtimeText: formatPlaytime(ownership.playtimeMinutes),
    });
  }
  return rows;
}

// Steam 원소가 차지한 플랫폼을 뺀 나머지를 수동 플랫폼 칸으로 만든다
function buildManualRows(values, steamOwnerships) {
  const steamPlatforms = [];
  for (const ownership of steamOwnerships) {
    steamPlatforms.push(ownership.platform);
  }

  const rows = [];
  for (const platform of PLATFORMS) {
    if (steamPlatforms.includes(platform)) {
      continue;
    }
    rows.push({
      value: platform,
      label: PLATFORM_LABELS[platform],
      isChecked: values.platforms.includes(platform),
      playtimeName: getPlaytimeFieldName(platform),
      playtimeText: values.playtimes[platform],
    });
  }
  return rows;
}

async function findGameOfUserGame(userGame) {
  const game = await Game.findById(userGame.game);
  if (!game) {
    throw createError(404, GAME_NOT_FOUND_MESSAGE);
  }
  return game;
}

function renderEditForm(res, status, userGame, game, values, errors) {
  const steamOwnerships = getSteamOwnerships(userGame);
  res.status(status).render("library/form", {
    title: "라이브러리 항목 수정",
    headerBack: getGameHref(userGame),
    gameTitle: game.title,
    formAction: "/library/" + userGame._id + "?_method=PUT",
    deleteAction: "/library/" + userGame._id + "?_method=DELETE",
    values,
    statusOptions: buildEditStatusOptions(steamOwnerships),
    steamRows: buildSteamRows(steamOwnerships),
    manualRows: buildManualRows(values, steamOwnerships),
    errors,
  });
}

// 항목과 거기에 딸린 일지·목표·리뷰·스냅샷을 함께 지운다. 묶음 삭제는 이 함수에만 둔다
async function deleteUserGameWithRecords(userGame) {
  const condition = { user: userGame.user, userGame: userGame._id };
  await JournalEntry.deleteMany(condition);
  await Goal.deleteMany(condition);
  await Review.deleteMany(condition);
  await PlaytimeSnapshot.deleteMany(condition);
  await userGame.deleteOne();
}

async function create(req, res) {
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const gameId = readText(body.game);
  const status = readStatus(body.status);
  const platform = readPlatform(body.platform);

  const game = await Game.findById(gameId);
  if (!game) {
    throw createError(404, GAME_NOT_FOUND_MESSAGE);
  }
  const gameHref = "/games/" + game._id;

  const existingUserGame = await UserGame.findOne({ user: req.user._id, game: game._id });
  if (existingUserGame) {
    req.session.flash = ALREADY_IN_LIBRARY_MESSAGE;
    return res.redirect(gameHref);
  }

  // 추가 폼은 게임 상세 화면에 있어서 다시 그리지 않고 그 화면으로 돌려보낸다
  if (status !== WISHLIST_STATUS && !platform) {
    req.session.flash = PLATFORM_REQUIRED_MESSAGE;
    return res.redirect(gameHref);
  }

  const ownerships = buildInitialOwnerships(status, platform);
  try {
    await UserGame.create({ user: req.user._id, game: game._id, status, ownerships });
  } catch (err) {
    // 같은 게임을 거의 동시에 두 번 추가하면 unique 인덱스가 막는다
    if (err.code !== 11000) {
      throw err;
    }
    req.session.flash = ALREADY_IN_LIBRARY_MESSAGE;
    return res.redirect(gameHref);
  }

  req.session.flash = ADDED_MESSAGE;
  res.redirect(gameHref);
}

async function edit(req, res) {
  const userGame = req.userGame;

  const game = await findGameOfUserGame(userGame);
  const values = getSavedFormValues(userGame);

  renderEditForm(res, 200, userGame, game, values, []);
}

async function update(req, res) {
  const userGame = req.userGame;
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const values = readEditForm(body);
  const steamOwnerships = getSteamOwnerships(userGame);

  const game = await findGameOfUserGame(userGame);
  const errors = checkEditForm(values, steamOwnerships);
  if (errors.length > 0) {
    return renderEditForm(res, 400, userGame, game, values, errors);
  }

  // 합계와 완료 시각은 저장 훅이 계산하므로 항상 문서를 고친 뒤 save()한다
  applyEditForm(userGame, values, steamOwnerships);
  try {
    await userGame.save();
  } catch (err) {
    if (err.name !== "ValidationError") {
      throw err;
    }
    return renderEditForm(res, 400, userGame, game, values, getValidationMessages(err));
  }

  req.session.flash = UPDATED_MESSAGE;
  res.redirect(getGameHref(userGame));
}

async function destroy(req, res) {
  const userGame = req.userGame;
  const steamOwnerships = getSteamOwnerships(userGame);

  // Steam 연결 중에 지우면 다음 동기화 때 다시 생기므로 막는다
  if (req.user.steam && steamOwnerships.length > 0) {
    req.session.flash = STEAM_DELETE_BLOCKED_MESSAGE;
    return res.redirect(getEditHref(userGame));
  }

  await deleteUserGameWithRecords(userGame);

  req.session.flash = DELETED_MESSAGE;
  res.redirect(GAMES_PATH);
}

module.exports = {
  listGames,
  create,
  edit,
  update,
  destroy,
  applyStatusChange,
  needsOwnedPlatform,
  getValidationMessages,
};
