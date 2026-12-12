const createError = require("http-errors");
const JournalEntry = require("../models/JournalEntry");
const Game = require("../models/Game");
const goalController = require("./goalController");
const { formatDateOnly, formatShortDate } = require("../services/displayFormat");

// 서버가 UTC로 돌아도 "오늘"은 한국 시간 날짜로 정한다
const KOREA_TIME_OFFSET_MS = 9 * 60 * 60 * 1000;
const DATE_TEXT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const ENTRY_NOT_FOUND_MESSAGE = "일지를 찾을 수 없습니다.";
const GAME_NOT_FOUND_MESSAGE = "게임을 찾을 수 없습니다.";
const PLAYED_ON_INVALID_MESSAGE = "플레이 날짜를 올바른 날짜로 입력해 주세요.";
const CREATED_MESSAGE = "일지를 저장했습니다.";
const UPDATED_MESSAGE = "일지를 수정했습니다.";
const DELETED_MESSAGE = "일지를 삭제했습니다.";
const NOTE_KIND_TEXT = "플레이 일지";

// 문자열이 아닌 값(객체 등)은 빈 문자열로 바꿔 쿼리 연산자 주입을 막는다
function readText(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
}

// 한국 시간 기준 오늘 날짜를 "2026-11-30" 형태로 돌려준다
function getTodayText() {
  const koreaNow = new Date(Date.now() + KOREA_TIME_OFFSET_MS);
  return koreaNow.toISOString().slice(0, 10);
}

// 저장된 날짜(UTC 자정)를 폼에 넣을 "2026-11-30" 형태로 바꾼다
function toDateText(date) {
  return date.toISOString().slice(0, 10);
}

// "2026-11-30"을 UTC 자정의 Date로 바꾼다. 형식이 틀리거나 없는 날짜(2월 30일 등)면 null
function parsePlayedOn(text) {
  if (!DATE_TEXT_PATTERN.test(text)) {
    return null;
  }
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  // 2월 30일은 3월 2일로 넘어가므로 다시 글자로 바꿔 같은지 확인한다
  if (toDateText(date) !== text) {
    return null;
  }
  return date;
}

// 폼 본문을 읽는다. 날짜를 비워 보내면 오늘로 본다
function readEntryForm(body) {
  let playedOn = readText(body.playedOn);
  if (playedOn === "") {
    playedOn = getTodayText();
  }
  return {
    title: readText(body.title),
    body: readText(body.body),
    playedOn,
  };
}

function getSavedFormValues(entry) {
  return {
    title: entry.title,
    body: entry.body,
    playedOn: toDateText(entry.playedOn),
  };
}

function getGameRecordsHref(gameId) {
  return "/games/" + gameId + "?tab=journal#records";
}

function getEditHref(entry) {
  return "/journal/" + entry._id + "/edit";
}

// 일지 하나를 화면에 바로 출력할 값으로 바꾼다
function buildEntryItem(entry) {
  return {
    title: entry.title,
    body: entry.body,
    playedOnText: formatDateOnly(entry.playedOn),
    editHref: getEditHref(entry),
  };
}

// 일지 하나를 일지 타일(views/partials/noteTile.ejs)에 출력할 값으로 바꾼다
function buildNoteTile(entry, gameTitle, href) {
  return {
    gameTitle,
    title: entry.title,
    metaText: formatShortDate(entry.playedOn) + " · " + NOTE_KIND_TEXT,
    href,
  };
}

// 한 게임의 일지를 타일로 바꾼다. 타일을 누르면 그 일지의 수정 화면으로 간다
function buildNoteTiles(entries, gameTitle) {
  const tiles = [];
  for (const entry of entries) {
    tiles.push(buildNoteTile(entry, gameTitle, getEditHref(entry)));
  }
  return tiles;
}

// 기록 화면용 항목. 게임 이름과 링크를 더하고, 연결된 게임이 지워진 일지는 뺀다
function buildRecordItems(entries) {
  const items = [];
  for (const entry of entries) {
    if (!entry.game) {
      continue;
    }
    const item = buildEntryItem(entry);
    item.gameTitle = entry.game.title;
    item.gameHref = "/games/" + entry.game._id;
    items.push(item);
  }
  return items;
}

function getValidationMessages(err) {
  const messages = [];
  for (const fieldError of Object.values(err.errors)) {
    messages.push(fieldError.message);
  }
  return messages;
}

// 날짜 확인과 스키마 검증을 함께 해서 문구 목록을 돌려준다
async function checkEntry(entry, playedOn) {
  const errors = [];
  if (!playedOn) {
    errors.push(PLAYED_ON_INVALID_MESSAGE);
  }
  try {
    await entry.validate();
  } catch (err) {
    if (err.name !== "ValidationError") {
      throw err;
    }
    for (const message of getValidationMessages(err)) {
      errors.push(message);
    }
  }
  return errors;
}

// 내 일지만 찾는다. 남의 일지여도 없는 것과 같이 404로 답한다
async function findOwnedEntry(entryId, userId) {
  const entry = await JournalEntry.findOne({ _id: entryId, user: userId });
  if (!entry) {
    throw createError(404, ENTRY_NOT_FOUND_MESSAGE);
  }
  return entry;
}

async function findGame(gameId) {
  const game = await Game.findById(gameId);
  if (!game) {
    throw createError(404, GAME_NOT_FOUND_MESSAGE);
  }
  return game;
}

function renderForm(res, status, options) {
  res.status(status).render("journal/form", {
    title: options.pageTitle,
    headerBack: getGameRecordsHref(options.game._id),
    pageTitle: options.pageTitle,
    gameTitle: options.game.title,
    formAction: options.formAction,
    deleteAction: options.deleteAction,
    values: options.values,
    errors: options.errors,
  });
}

function renderCreateForm(res, status, userGame, game, values, errors) {
  renderForm(res, status, {
    pageTitle: "일지 작성",
    game,
    formAction: "/library/" + userGame._id + "/journal",
    deleteAction: null,
    values,
    errors,
  });
}

function renderEditForm(res, status, entry, game, values, errors) {
  renderForm(res, status, {
    pageTitle: "일지 수정",
    game,
    formAction: "/journal/" + entry._id + "?_method=PUT",
    deleteAction: "/journal/" + entry._id + "?_method=DELETE",
    values,
    errors,
  });
}

async function index(req, res) {
  const entries = await JournalEntry.find({ user: req.user._id })
    .sort({ playedOn: -1, createdAt: -1 })
    .populate("game");
  const goals = await goalController.buildPendingGoals(req.user._id);

  res.render("journal/index", {
    title: "기록",
    headerLabel: "기록",
    headerHref: "/journal",
    entries: buildRecordItems(entries),
    goals,
  });
}

async function create(req, res) {
  const userGame = req.userGame;
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const values = readEntryForm(body);
  const playedOn = parsePlayedOn(values.playedOn);

  // 주인과 게임은 본문이 아니라 로그인 사용자와 라이브러리 항목에서 넣는다
  const entry = new JournalEntry({
    user: req.user._id,
    userGame: userGame._id,
    game: userGame.game,
    title: values.title,
    body: values.body,
  });
  if (playedOn) {
    entry.playedOn = playedOn;
  }

  const errors = await checkEntry(entry, playedOn);
  if (errors.length > 0) {
    const game = await findGame(userGame.game);
    return renderCreateForm(res, 400, userGame, game, values, errors);
  }

  await entry.save();

  req.session.flash = CREATED_MESSAGE;
  res.redirect(getGameRecordsHref(userGame.game));
}

async function edit(req, res) {
  const entry = await findOwnedEntry(req.params.entryId, req.user._id);

  const game = await findGame(entry.game);
  const values = getSavedFormValues(entry);

  renderEditForm(res, 200, entry, game, values, []);
}

async function update(req, res) {
  const entry = await findOwnedEntry(req.params.entryId, req.user._id);
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const values = readEntryForm(body);
  const playedOn = parsePlayedOn(values.playedOn);

  entry.title = values.title;
  entry.body = values.body;
  if (playedOn) {
    entry.playedOn = playedOn;
  }

  const errors = await checkEntry(entry, playedOn);
  if (errors.length > 0) {
    const game = await findGame(entry.game);
    return renderEditForm(res, 400, entry, game, values, errors);
  }

  await entry.save();

  req.session.flash = UPDATED_MESSAGE;
  res.redirect(getGameRecordsHref(entry.game));
}

async function destroy(req, res) {
  const entry = await findOwnedEntry(req.params.entryId, req.user._id);

  await entry.deleteOne();

  req.session.flash = DELETED_MESSAGE;
  res.redirect(getGameRecordsHref(entry.game));
}

module.exports = {
  index,
  create,
  edit,
  update,
  destroy,
  getTodayText,
  buildNoteTile,
  buildNoteTiles,
};
