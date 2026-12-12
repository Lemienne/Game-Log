const createError = require("http-errors");
const { isObjectIdOrHexString } = require("mongoose");
const UserGame = require("../models/UserGame");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlaytime, formatPlatformLabels } = require("../services/displayFormat");

const QUEUE_STATUS = "backlog";
const CARD_STATUS_TEXT = "플레이 예정";
const CARD_COVER_SIZE = "cover_big";
const ROW_COVER_SIZE = "cover_small";
const ORDER_NUMBER_LENGTH = 2;
const ORDER_INVALID_MESSAGE = "순서를 저장하지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.";

// 순서 번호를 "01"처럼 두 자리 글자로 만든다
function formatOrderNumber(order) {
  return String(order).padStart(ORDER_NUMBER_LENGTH, "0");
}

// 위쪽 큰 커버 카드에 출력할 값
function toQueueCard(userGame) {
  const game = userGame.game;
  return {
    id: userGame._id.toString(),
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
    id: userGame._id.toString(),
    href: "/games/" + game._id,
    title: game.title,
    coverUrl: getCoverUrl(game, ROW_COVER_SIZE),
    platformText: formatPlatformLabels(userGame.ownerships),
    orderText: formatOrderNumber(order),
  };
}

// 리스트업: "예정" 항목을 사용자가 정한 순서로 보여 준다. 순서가 없는 예전 항목은 추가한 순서로 맨 앞에 온다
async function index(req, res) {
  const userGames = await UserGame.find({ user: req.user._id, status: QUEUE_STATUS })
    .sort({ queueOrder: 1, createdAt: 1, _id: 1 })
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
    // 두 개 이상일 때만 순서를 바꿀 수 있으므로 손잡이와 스크립트를 그린다
    canReorder: rows.length > 1,
  });
}

// 본문의 ids가 ObjectId 형식 글자들의 배열이면 그대로 돌려주고, 아니면 null
function readOrderIds(ids) {
  if (!Array.isArray(ids)) {
    return null;
  }
  for (const id of ids) {
    if (typeof id !== "string" || !isObjectIdOrHexString(id)) {
      return null;
    }
  }
  return ids;
}

// 보낸 id 순서대로 항목을 늘어놓는다. 빠지거나 겹치거나 내 예정 항목이 아닌 id가 있으면 null
function arrangeByIds(userGames, ids) {
  if (ids.length !== userGames.length) {
    return null;
  }

  const userGamesById = new Map();
  for (const userGame of userGames) {
    userGamesById.set(userGame._id.toString(), userGame);
  }

  const arranged = [];
  for (const id of ids) {
    const userGame = userGamesById.get(id);
    if (!userGame) {
      return null;
    }
    // 같은 id가 다시 나오면 찾지 못하도록 지운다
    userGamesById.delete(id);
    arranged.push(userGame);
  }
  return arranged;
}

// 리스트업 순서 저장: 내 예정 항목 전체를 보낸 순서대로 1, 2, 3…으로 매긴다
async function updateOrder(req, res) {
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const ids = readOrderIds(body.ids);
  if (!ids) {
    throw createError(400, ORDER_INVALID_MESSAGE);
  }

  const userGames = await UserGame.find({ user: req.user._id, status: QUEUE_STATUS });
  const arranged = arrangeByIds(userGames, ids);
  if (!arranged) {
    throw createError(400, ORDER_INVALID_MESSAGE);
  }

  for (let position = 0; position < arranged.length; position++) {
    arranged[position].queueOrder = position + 1;
  }
  // 바뀐 문서만 한 번에 저장한다. 상태는 그대로라 순서 훅은 값을 바꾸지 않는다
  await UserGame.bulkSave(arranged);

  res.json({ ids });
}

module.exports = {
  index,
  updateOrder,
  arrangeByIds,
};
