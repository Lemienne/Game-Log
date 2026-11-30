const UserGame = require("../models/UserGame");
const { getCoverUrl } = require("../services/gameCatalog");
const { STATUSES, STATUS_LABELS, PLATFORMS, PLATFORM_LABELS } = require("../config/constants");

const WISHLIST_STATUS = "wishlist";
const QUEUE_STATUS = "backlog";
const DEFAULT_SORT = "recent";
const COVER_SIZE = "cover_small";

// 보유 게임 탭에서 고를 수 있는 상태 (위시리스트 제외)
const OWNED_STATUSES = STATUSES.filter(function (status) {
  return status !== WISHLIST_STATUS;
});

const SORT_OPTIONS = [
  { value: "recent", label: "최근 추가순" },
  { value: "title", label: "제목순" },
  { value: "playtime", label: "플레이 시간순" },
];

const NO_PLAYTIME_TEXT = "아직 플레이하지 않음";
const FILTER_EMPTY_MESSAGE = "조건에 맞는 게임이 없습니다.";
const OWNED_EMPTY_MESSAGE = "아직 라이브러리에 담은 게임이 없습니다.";
const WISHLIST_EMPTY_MESSAGE = "위시리스트에 담은 게임이 없습니다.";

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

// 분을 "12시간 30분" 형태로 바꾼다
function formatPlaytime(minutes) {
  if (minutes === 0) {
    return NO_PLAYTIME_TEXT;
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

function formatPlatforms(ownerships) {
  const labels = [];
  for (const ownership of ownerships) {
    labels.push(PLATFORM_LABELS[ownership.platform]);
  }
  return labels.join(", ");
}

// 화면에 바로 출력할 값만 담은 항목으로 바꾼다
function toListItem(userGame) {
  const game = userGame.game;
  const isWishlist = userGame.status === WISHLIST_STATUS;

  // 플랫폼과 플레이 시간을 " · "로 이어 한 줄로 보여 준다. 위시리스트는 플레이 시간이 없다
  const details = [];
  const platformText = formatPlatforms(userGame.ownerships);
  if (platformText) {
    details.push(platformText);
  }
  if (!isWishlist) {
    details.push(formatPlaytime(userGame.totalPlaytimeMinutes));
  }

  return {
    href: "/games/" + game._id,
    title: game.title,
    coverUrl: getCoverUrl(game, COVER_SIZE),
    statusLabel: STATUS_LABELS[userGame.status],
    detailText: details.join(" · "),
  };
}

function toListItems(userGames) {
  const items = [];
  for (const userGame of userGames) {
    items.push(toListItem(userGame));
  }
  return items;
}

function getTabHref(isWishlist) {
  if (isWishlist) {
    return "/library?status=" + WISHLIST_STATUS;
  }
  return "/library";
}

function buildStatusOptions() {
  const statusOptions = [{ value: "", label: "모든 상태" }];
  for (const status of OWNED_STATUSES) {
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

// 결과가 없을 때 보여 줄 문구와 링크. 필터를 썼으면 필터를 풀도록 안내한다
function getEmptyState(options) {
  const hasFilter = Boolean(options.status || options.platform || options.keyword);
  if (hasFilter) {
    return {
      message: FILTER_EMPTY_MESSAGE,
      linkHref: getTabHref(options.isWishlist),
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

async function index(req, res) {
  const options = readListOptions(req.query);

  const userGames = await findLibraryGames(req.user._id, options);
  const items = toListItems(userGames);

  res.render("library/index", {
    title: "라이브러리",
    headerLabel: "라이브러리",
    headerHref: "/library",
    showSearch: true,
    tabs: [
      { label: "보유 게임", href: getTabHref(false), isCurrent: !options.isWishlist },
      { label: "위시리스트", href: getTabHref(true), isCurrent: options.isWishlist },
    ],
    options,
    statusOptions: buildStatusOptions(),
    platformOptions: buildPlatformOptions(),
    sortOptions: SORT_OPTIONS,
    items,
    emptyState: getEmptyState(options),
  });
}

// 리스트업: "예정" 항목을 추가한 순서(오래된 것부터)로 보여 준다
async function queue(req, res) {
  const userGames = await UserGame.find({ user: req.user._id, status: QUEUE_STATUS })
    .sort({ createdAt: 1 })
    .populate("game");

  const items = toListItems(removeMissingGames(userGames));

  res.render("library/queue", {
    title: "리스트업",
    headerLabel: "리스트업",
    headerHref: "/queue",
    showSearch: true,
    items,
  });
}

module.exports = {
  index,
  queue,
};
