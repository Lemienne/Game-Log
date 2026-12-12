const UserGame = require("../models/UserGame");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlaytime, formatPlatformLabels } = require("../services/displayFormat");

const QUEUE_STATUS = "backlog";
const CARD_STATUS_TEXT = "플레이 예정";
const CARD_COVER_SIZE = "cover_big";
const ROW_COVER_SIZE = "cover_small";
const ORDER_NUMBER_LENGTH = 2;

// 순서 번호를 "01"처럼 두 자리 글자로 만든다
function formatOrderNumber(order) {
  return String(order).padStart(ORDER_NUMBER_LENGTH, "0");
}

// 위쪽 큰 커버 카드에 출력할 값
function toQueueCard(userGame) {
  const game = userGame.game;
  return {
    href: "/games/" + game._id,
    title: game.title,
    coverUrl: getCoverUrl(game, CARD_COVER_SIZE),
    playtimeText: formatPlaytime(userGame.totalPlaytimeMinutes),
  };
}

// 아래 "나의 플레이 순서" 행에 출력할 값
function toQueueRow(userGame, order) {
  const game = userGame.game;
  return {
    href: "/games/" + game._id,
    title: game.title,
    coverUrl: getCoverUrl(game, ROW_COVER_SIZE),
    platformText: formatPlatformLabels(userGame.ownerships),
    orderText: formatOrderNumber(order),
  };
}

// 리스트업: "예정" 항목을 추가한 순서(오래된 것부터)로 보여 준다
async function index(req, res) {
  const userGames = await UserGame.find({ user: req.user._id, status: QUEUE_STATUS })
    .sort({ createdAt: 1 })
    .populate("game");

  const cards = [];
  const rows = [];
  for (const userGame of userGames) {
    // 연결된 Game이 지워진 항목은 화면에 그릴 수 없으므로 뺀다
    if (!userGame.game) {
      continue;
    }
    cards.push(toQueueCard(userGame));
    rows.push(toQueueRow(userGame, rows.length + 1));
  }

  res.render("library/queue", {
    title: "리스트업",
    headerLabel: "리스트업",
    headerHref: "/queue",
    showSearch: true,
    cardStatusText: CARD_STATUS_TEXT,
    cards,
    rows,
  });
}

module.exports = {
  index,
};
