const UserGame = require("../models/UserGame");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlatformLabels } = require("../services/displayFormat");
const { PLATFORMS, PLATFORM_LABELS, STATUS_LABELS } = require("../config/constants");

const GAMES_PATH = "/library/games";
const WISHLIST_STATUS = "wishlist";
const RECENT_ITEM_LIMIT = 6;
const COVER_SIZE = "cover_big";

// 플랫폼마다 그 플랫폼을 가진 게임 수를 센다. 게임이 있는 플랫폼만 정해진 순서대로 돌려준다
function countGamesByPlatform(userGames) {
  const counts = {};
  for (const userGame of userGames) {
    for (const ownership of userGame.ownerships) {
      const platform = ownership.platform;
      if (!counts[platform]) {
        counts[platform] = 0;
      }
      counts[platform] += 1;
    }
  }

  const platformLinks = [];
  for (const platform of PLATFORMS) {
    if (counts[platform]) {
      platformLinks.push({
        label: PLATFORM_LABELS[platform],
        gameCount: counts[platform],
        href: GAMES_PATH + "?platform=" + platform,
      });
    }
  }
  return platformLinks;
}

// 최근 활동 카드 아래에 보여 줄 글자. 위시리스트는 플랫폼이 없어서 상태 이름을 보여 준다
function getRecentDetailText(userGame) {
  if (userGame.status === WISHLIST_STATUS) {
    return STATUS_LABELS[WISHLIST_STATUS];
  }
  return formatPlatformLabels(userGame.ownerships);
}

function toRecentCards(userGames) {
  const cards = [];
  for (const userGame of userGames) {
    // 연결된 Game이 지워진 항목은 화면에 그릴 수 없으므로 뺀다
    if (!userGame.game) {
      continue;
    }
    cards.push({
      href: "/games/" + userGame.game._id,
      title: userGame.game.title,
      coverUrl: getCoverUrl(userGame.game, COVER_SIZE),
      detailText: getRecentDetailText(userGame),
    });
  }
  return cards;
}

// 라이브러리 진입 화면: 메뉴, 플랫폼별 게임 수, 최근에 바뀐 항목
async function index(req, res) {
  const userId = req.user._id;

  // 플랫폼별 개수는 보유 정보만 있으면 되므로 게임 정보 없이 가져온다
  const ownedGames = await UserGame.find({ user: userId }).select("ownerships").lean();
  const recentGames = await UserGame.find({ user: userId })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(RECENT_ITEM_LIMIT)
    .populate("game")
    .lean();

  res.render("library/menu", {
    title: "라이브러리",
    headerLabel: "라이브러리",
    headerHref: "/library",
    showSearch: true,
    platformLinks: countGamesByPlatform(ownedGames),
    recentCards: toRecentCards(recentGames),
  });
}

module.exports = {
  index,
};
