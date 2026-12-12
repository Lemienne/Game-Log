const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const path = require("node:path");
const express = require("express");
const ejs = require("ejs");
const methodOverride = require("method-override");
const Goal = require("../models/Goal");
const UserGame = require("../models/UserGame");
const goalController = require("../controllers/goalController");
const libraryRouter = require("../routes/library");
const goalsRouter = require("../routes/goals");

const user = "000000000000000000000001";
const otherUser = "000000000000000000000002";
const userGame = "000000000000000000000003";
const otherUserGame = "000000000000000000000004";
const game = "000000000000000000000005";
const goalId = "000000000000000000000006";
const detailHref = "/games/" + game + "?tab=goals#records";

async function startRouter(t) {
  const app = express();
  app.set("env", "test");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "../views"));
  app.locals.showNavigation = false;
  app.use(express.json(), express.urlencoded({ extended: false }), methodOverride("_method"));
  app.use((req, res, next) => {
    req.user = { _id: req.get("x-test-user") || user };
    req.session = {};
    next();
  });
  app.use("/library", libraryRouter);
  app.use("/goals", goalsRouter);
  app.use((err, req, res, next) => {
    res.status(err.status || 500).json({ message: err.message });
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port;
}

test("목표 추가는 로그인 사용자의 라이브러리 항목에만 저장한다", async (t) => {
  const ownEntry = { _id: userGame, game };
  const saved = [];
  t.mock.method(UserGame, "findOne", async (filter) => {
    assert.equal(filter.user, user);
    return filter._id === userGame ? ownEntry : null;
  });
  t.mock.method(Goal, "create", async (doc) => {
    await new Goal(doc).validate();
    saved.push(doc);
  });

  const baseUrl = await startRouter(t);
  const form = (text) => ({
    method: "POST",
    body: new URLSearchParams({ text, user: otherUser, game: otherUserGame }),
    redirect: "manual",
  });
  const created = await fetch(baseUrl + "/library/" + userGame + "/goals", form(" 첫 목표 "));
  assert.equal(created.status, 303);
  assert.equal(created.headers.get("location"), detailHref);
  assert.deepEqual(saved, [{ user, userGame, game, text: "첫 목표" }]);

  const invalid = await fetch(baseUrl + "/library/" + userGame + "/goals", form("  "));
  assert.equal(invalid.status, 400);
  assert.match(await invalid.text(), /목표를 입력해 주세요/);
  const tooLong = await fetch(baseUrl + "/library/" + userGame + "/goals", form("가".repeat(201)));
  assert.equal(tooLong.status, 400);
  const html = await tooLong.text();
  assert.ok(html.includes("가".repeat(201)));
  assert.match(html, /200자/);
  const denied = await fetch(baseUrl + "/library/" + otherUserGame + "/goals", form("목표"));
  assert.equal(denied.status, 404);
  assert.equal(saved.length, 1);
});

test("내 목표만 완료·취소·삭제할 수 있고 잘못된 완료 값은 거부한다", async (t) => {
  let saveCount = 0;
  let deleted = false;
  const goal = {
    game,
    isDone: false,
    async save() {
      saveCount++;
      this.doneAt = this.isDone ? new Date("2026-12-05T00:00:00Z") : undefined;
    },
    async deleteOne() {
      deleted = true;
    },
  };
  t.mock.method(Goal, "findOne", async (filter) => {
    return filter._id === goalId && filter.user === user && !deleted ? goal : null;
  });

  const baseUrl = await startRouter(t);
  const goalUrl = baseUrl + "/goals/" + goalId;
  const patch = (isDone, account = user) => ({
    method: "PATCH",
    headers: { "Content-Type": "application/json", Accept: "application/json", "x-test-user": account },
    body: JSON.stringify({ isDone }),
  });
  const denied = await fetch(goalUrl, patch(true, otherUser));
  assert.equal(denied.status, 404);
  const malformedId = await fetch(baseUrl + "/goals/not-an-id", patch(true));
  assert.equal(malformedId.status, 404);
  const invalid = await fetch(goalUrl, patch("true"));
  assert.equal(invalid.status, 400);

  const done = await fetch(goalUrl, patch(true));
  assert.equal(done.status, 200);
  assert.deepEqual(await done.json(), { isDone: true, doneAt: "2026-12-05T00:00:00.000Z" });
  const duplicate = await fetch(goalUrl, patch(true));
  assert.equal(duplicate.status, 200);
  assert.equal(saveCount, 1);
  const undo = await fetch(goalUrl, patch(false));
  assert.deepEqual(await undo.json(), { isDone: false, doneAt: null });

  const fallback = await fetch(goalUrl + "?_method=PATCH", {
    method: "POST", body: new URLSearchParams({ isDone: "true" }), redirect: "manual",
  });
  assert.equal(fallback.status, 303);
  assert.equal(fallback.headers.get("location"), detailHref);
  assert.equal(goal.isDone, true);

  const deleteDenied = await fetch(goalUrl, { method: "DELETE", headers: { "x-test-user": otherUser } });
  assert.equal(deleteDenied.status, 404);
  assert.equal(deleted, false);
  const deleteOwn = await fetch(goalUrl + "?_method=DELETE", { method: "POST", redirect: "manual" });
  assert.equal(deleteOwn.status, 303);
  assert.equal(deleteOwn.headers.get("location"), detailHref);
  assert.equal(deleted, true);
});

test("기록에는 내 진행 중인 목표와 게임 링크가 표시된다", async (t) => {
  const query = {
    sort() { return this; },
    populate(field, projection) {
      assert.equal(field, "game");
      assert.equal(projection, "title");
      return this;
    },
    async lean() {
      return [
        { _id: goalId, text: "보스 도전", isDone: false, game: { _id: game, title: "테스트 게임" } },
        { _id: otherUserGame, text: "삭제된 게임", isDone: false, game: null },
      ];
    },
  };
  t.mock.method(Goal, "find", (filter) => {
    assert.deepEqual(filter, { user, isDone: false });
    return query;
  });

  const goals = await goalController.buildPendingGoals(user);
  assert.deepEqual(goals, [{
    id: goalId,
    text: "보스 도전",
    isDone: false,
    nextIsDone: "true",
    toggleLabel: "완료 표시",
    statusText: "진행 중",
    gameTitle: "테스트 게임",
    gameHref: detailHref,
  }]);
  const html = await ejs.renderFile(path.join(__dirname, "../views/journal/index.ejs"), {
    title: "기록", showNavigation: false, flash: null, showSearch: true,
    headerBack: null, headerLabel: "기록", headerHref: "/journal", headerMoreHref: null,
    tab: "journal", tabLinks: [],
    tabData: { quickGames: [], latestDateText: null, latestCards: [], olderNotes: [], goals },
  });
  assert.match(html, /진행 중인 목표/);
  assert.match(html, /테스트 게임/);
  assert.match(html, /보스 도전/);
  assert.match(html, /data-goal-message/);
  assert.doesNotMatch(html, /삭제된 게임/);
});

test("목표 노트 탭은 내 목표를 진행 중과 완료로 나눈다", async (t) => {
  const query = {
    sort() { return this; },
    populate() { return this; },
    async lean() {
      return [
        { _id: goalId, text: "진행 목표", isDone: false, game: { _id: game, title: "테스트 게임" } },
        { _id: userGame, text: "끝낸 목표", isDone: true, game: { _id: game, title: "테스트 게임" } },
        { _id: otherUserGame, text: "삭제된 게임", isDone: true, game: null },
      ];
    },
  };
  t.mock.method(Goal, "find", (filter) => {
    assert.deepEqual(filter, { user });
    return query;
  });

  const notes = await goalController.buildGoalNotes(user);
  assert.deepEqual(notes.pendingGoals.map((goal) => goal.text), ["진행 목표"]);
  assert.deepEqual(notes.doneGoals.map((goal) => goal.text), ["끝낸 목표"]);
  assert.equal(notes.doneGoals[0].toggleLabel, "완료 취소");
});

test("게임 목표 탭은 추가·완료·삭제 UI를 그리고 목표 문구를 이스케이프한다", async () => {
  const html = await ejs.renderFile(path.join(__dirname, "../views/games/tabs/goals.ejs"), {
    tabData: {
      formAction: "/library/" + userGame + "/goals",
      goals: [{
        id: goalId, text: "<기록>", isDone: false, nextIsDone: "true", toggleLabel: "완료 표시", statusText: "진행 중",
      }],
    },
  });
  assert.match(html, /목표 추가/);
  assert.match(html, /aria-label="완료 표시"/);
  assert.ok(html.includes("/goals/" + goalId + "?_method=DELETE"));
  assert.match(html, /\/javascripts\/goal-toggle.js/);
  assert.match(html, /&lt;기록&gt;/);
});
