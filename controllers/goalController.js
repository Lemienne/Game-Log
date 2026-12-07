const createError = require("http-errors");
const { isObjectIdOrHexString } = require("mongoose");
const Goal = require("../models/Goal");

function getGameGoalsHref(gameId) {
  return "/games/" + gameId + "?tab=goals#records";
}

// 남의 목표와 없는 목표에 동일하게 404를 돌려준다
async function findOwnedGoal(goalId, userId) {
  if (!isObjectIdOrHexString(goalId)) {
    throw createError(404, "목표를 찾을 수 없습니다.");
  }
  const goal = await Goal.findOne({ _id: goalId, user: userId });
  if (!goal) {
    throw createError(404, "목표를 찾을 수 없습니다.");
  }
  return goal;
}

async function buildGoalTab(userGame) {
  const goals = await Goal.find({ user: userGame.user, userGame: userGame._id })
    .sort({ isDone: 1, createdAt: -1, _id: -1 })
    .lean();
  return { formAction: "/library/" + userGame._id + "/goals", goals };
}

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

async function create(req, res) {
  const userGame = req.userGame;
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  try {
    await Goal.create({ user: req.user._id, userGame: userGame._id, game: userGame.game, text: text.trim() });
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
  req.session.flash = "목표를 추가했습니다.";
  res.redirect(303, getGameGoalsHref(userGame.game));
}

async function update(req, res) {
  const goal = await findOwnedGoal(req.params.goalId, req.user._id);
  const wantsJson = wantsJsonResponse(req);
  const nextIsDone = readNextIsDone(req.body?.isDone, wantsJson);
  if (nextIsDone === null) {
    throw createError(400, "완료 상태를 올바르게 지정해 주세요.");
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

async function destroy(req, res) {
  const goal = await findOwnedGoal(req.params.goalId, req.user._id);
  await goal.deleteOne();
  req.session.flash = "목표를 삭제했습니다.";
  res.redirect(303, getGameGoalsHref(goal.game));
}

module.exports = { buildGoalTab, buildPendingGoals, create, update, destroy };
