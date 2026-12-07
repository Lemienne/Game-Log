const createError = require("http-errors");
const { isObjectIdOrHexString } = require("mongoose");
const Goal = require("../models/Goal");

const GOAL_NOT_FOUND_MESSAGE = "목표를 찾을 수 없습니다.";
const DONE_STATE_INVALID_MESSAGE = "완료 상태를 올바르게 지정해 주세요.";
const CREATED_MESSAGE = "목표를 추가했습니다.";
const DELETED_MESSAGE = "목표를 삭제했습니다.";

function getGameGoalsHref(gameId) {
  return "/games/" + gameId + "?tab=goals#records";
}

// 남의 목표와 없는 목표에 동일하게 404를 돌려준다
async function findOwnedGoal(goalId, userId) {
  if (!isObjectIdOrHexString(goalId)) {
    throw createError(404, GOAL_NOT_FOUND_MESSAGE);
  }
  const goal = await Goal.findOne({ _id: goalId, user: userId });
  if (!goal) {
    throw createError(404, GOAL_NOT_FOUND_MESSAGE);
  }
  return goal;
}

// 게임 상세의 목표 탭에 보여 줄 값을 만든다. 진행 중인 목표가 먼저 온다
async function buildGoalTab(userGame) {
  const goals = await Goal.find({ user: userGame.user, userGame: userGame._id })
    .sort({ isDone: 1, createdAt: -1, _id: -1 })
    .lean();
  return { formAction: "/library/" + userGame._id + "/goals", goals };
}

// 기록 화면에 보여 줄 진행 중인 목표 목록. 게임이 지워진 목표는 뺀다
async function buildPendingGoals(userId) {
  const goals = await Goal.find({ user: userId, isDone: false })
    .sort({ createdAt: -1, _id: -1 })
    .populate("game", "title")
    .lean();

  const items = [];
  for (const goal of goals) {
    if (!goal.game) {
      continue;
    }
    items.push({
      text: goal.text,
      gameTitle: goal.game.title,
      gameHref: getGameGoalsHref(goal.game._id),
    });
  }
  return items;
}

// fetch로 보낸 요청이면 JSON으로, 폼으로 보낸 요청이면 화면 이동으로 답한다
function wantsJsonResponse(req) {
  if (req.is("application/json")) {
    return true;
  }
  return req.accepts(["html", "json"]) === "json";
}

// 바꿀 완료 상태를 읽는다. true/false 값은 늘 받고, 폼 요청이면 "true"/"false" 글자도 받는다. 그 밖에는 null
function readNextIsDone(isDone, wantsJson) {
  if (typeof isDone === "boolean") {
    return isDone;
  }
  if (wantsJson) {
    return null;
  }
  if (isDone === "true") {
    return true;
  }
  if (isDone === "false") {
    return false;
  }
  return null;
}

// 라이브러리 항목에 목표를 추가한다. 입력이 틀리면 목표 추가 폼을 다시 보여 준다
async function create(req, res) {
  const userGame = req.userGame;
  let text = "";
  if (typeof req.body?.text === "string") {
    text = req.body.text;
  }

  try {
    await Goal.create({
      user: req.user._id,
      userGame: userGame._id,
      game: userGame.game,
      text: text.trim(),
    });
  } catch (error) {
    if (error.name !== "ValidationError" || !error.errors.text) {
      throw error;
    }
    return res.status(400).render("goals/form", {
      title: "목표 추가",
      headerBack: getGameGoalsHref(userGame.game),
      formAction: "/library/" + userGame._id + "/goals",
      values: { text },
      errors: [error.errors.text.message],
    });
  }

  req.session.flash = CREATED_MESSAGE;
  res.redirect(303, getGameGoalsHref(userGame.game));
}

// 목표의 완료 상태를 바꾼다. 같은 상태로 바꾸라는 요청이면 저장하지 않는다
async function update(req, res) {
  const goal = await findOwnedGoal(req.params.goalId, req.user._id);
  const wantsJson = wantsJsonResponse(req);
  const nextIsDone = readNextIsDone(req.body?.isDone, wantsJson);
  if (nextIsDone === null) {
    throw createError(400, DONE_STATE_INVALID_MESSAGE);
  }

  if (goal.isDone !== nextIsDone) {
    goal.isDone = nextIsDone;
    await goal.save();
  }

  if (wantsJson) {
    return res.json({ isDone: goal.isDone, doneAt: goal.doneAt || null });
  }
  res.redirect(303, getGameGoalsHref(goal.game));
}

// 내 목표를 지우고 그 게임의 목표 탭으로 돌아간다
async function destroy(req, res) {
  const goal = await findOwnedGoal(req.params.goalId, req.user._id);
  await goal.deleteOne();
  req.session.flash = DELETED_MESSAGE;
  res.redirect(303, getGameGoalsHref(goal.game));
}

module.exports = { buildGoalTab, buildPendingGoals, create, update, destroy };
