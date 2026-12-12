const UserGame = require("../models/UserGame");
const { getCoverUrl } = require("../services/gameCatalog");
const { formatPlaytime, formatPlatformLabels } = require("../services/displayFormat");

const PLAYING_STATUS = "playing";
const QUEUE_STATUS = "backlog";
const COVER_SIZE = "cover_big";

// 플레이 중 게임은 최근에 바뀐 것부터 보여 준다
function comparePlaying(first, second) {
  return second.updatedAt - first.updatedAt;
}

// 예정 게임은 리스트업 순서대로 보여 준다. 순서가 없는 항목은 먼저 담은 것부터 앞에 온다
function compareQueue(first, second) {
  const firstOrder = first.queueOrder || 0;
  const secondOrder = second.queueOrder || 0;
  if (firstOrder !== secondOrder) {
    return firstOrder - secondOrder;
  }
  return first.createdAt - second.createdAt;
}

function getNewEntryHref(userGame) {
  return "/library/" + userGame._id + "/journal/new";
}

// 게임 행에 한 줄로 보여 줄 "플랫폼 · 플레이 시간" 문구를 만든다
function buildMetaText(userGame) {
  const platformsText = formatPlatformLabels(userGame.ownerships);
  const playtimeText = formatPlaytime(userGame.totalPlaytimeMinutes);
  if (platformsText === "") {
    return playtimeText;
  }
  return platformsText + " · " + playtimeText;
}

// 라이브러리 항목을 게임 행과 빠른 목록 타일에 출력할 값으로 바꾼다
function toQuickGame(userGame) {
  const game = userGame.game;
  return {
    href: getNewEntryHref(userGame),
    title: game.title,
    coverUrl: getCoverUrl(game, COVER_SIZE),
    metaText: buildMetaText(userGame),
  };
}

function toQuickGames(userGames) {
  const quickGames = [];
  for (const userGame of userGames) {
    quickGames.push(toQuickGame(userGame));
  }
  return quickGames;
}

// 일지를 바로 쓸 수 있는 내 "플레이 중"과 "예정" 게임을 한 번에 찾아 두 목록으로 나눈다
async function buildQuickJournalGames(userId) {
  const userGames = await UserGame.find({
    user: userId,
    status: { $in: [PLAYING_STATUS, QUEUE_STATUS] },
  }).populate("game");

  const playing = [];
  const queue = [];
  for (const userGame of userGames) {
    // 연결된 게임이 지워진 항목은 화면에 그릴 수 없으므로 뺀다
    if (!userGame.game) {
      continue;
    }
    if (userGame.status === PLAYING_STATUS) {
      playing.push(userGame);
    } else {
      queue.push(userGame);
    }
  }
  playing.sort(comparePlaying);
  queue.sort(compareQueue);

  return {
    playing: toQuickGames(playing),
    queue: toQuickGames(queue),
  };
}

// 일지 쓸 게임 고르기: 플레이 중과 예정 게임을 나눠 보여 주고, 고르면 그 게임의 작성 화면으로 간다
async function pick(req, res) {
  const quickGames = await buildQuickJournalGames(req.user._id);

  res.render("journal/pick", {
    title: "일지 쓸 게임 고르기",
    headerBack: "/journal",
    playing: quickGames.playing,
    queue: quickGames.queue,
  });
}

module.exports = { pick, buildQuickJournalGames };
