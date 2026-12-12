// 시연용 계정 10개와 라이브러리·일지·리뷰·목표를 넣는다. 사용법: node scripts/seedDemo.js <비밀번호>
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const connectDB = require("../config/db");
const { PASSWORD_MIN_LENGTH } = require("../config/constants");
const gameCatalog = require("../services/gameCatalog");
const User = require("../models/User");
const Game = require("../models/Game");
const UserGame = require("../models/UserGame");
const JournalEntry = require("../models/JournalEntry");
const Review = require("../models/Review");
const Goal = require("../models/Goal");
const PlaytimeSnapshot = require("../models/PlaytimeSnapshot");
const { GAME_IGDB_IDS, DEMO_ACCOUNTS } = require("./demoData");

const BCRYPT_SALT_ROUNDS = 10;
const MANUAL_SOURCE = "manual";
const KOREA_TIME_OFFSET_MS = 9 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// 실행 인자에서 비밀번호를 읽는다. 없거나 짧으면 null
function readPassword() {
  const password = process.argv[2];
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    return null;
  }
  return password;
}

function printUsage() {
  console.log("사용법: node scripts/seedDemo.js <비밀번호>");
  console.log("비밀번호는 " + PASSWORD_MIN_LENGTH + "자 이상이어야 합니다. 아무것도 바꾸지 않고 끝냅니다.");
}

function getDemoEmails() {
  const emails = [];
  for (const account of DEMO_ACCOUNTS) {
    emails.push(account.email);
  }
  return emails;
}

// 시연 계정 10명과 그 사람들의 기록만 지운다. 다른 사용자와 Game은 건드리지 않는다
async function removeOldDemoData() {
  const oldUsers = await User.find({ email: { $in: getDemoEmails() } }, "_id");
  const oldUserIds = [];
  for (const oldUser of oldUsers) {
    oldUserIds.push(oldUser._id);
  }
  if (oldUserIds.length === 0) {
    return 0;
  }

  const condition = { user: { $in: oldUserIds } };
  await Goal.deleteMany(condition);
  await Review.deleteMany(condition);
  await JournalEntry.deleteMany(condition);
  await PlaytimeSnapshot.deleteMany(condition);
  await UserGame.deleteMany(condition);
  await User.deleteMany({ _id: { $in: oldUserIds } });
  return oldUserIds.length;
}

// 정해 둔 게임을 DB에서 찾고, 없으면 IGDB에서 받아 저장한다. 이름표 → Game 대응을 돌려준다
async function prepareGames() {
  const igdbIds = Object.values(GAME_IGDB_IDS);
  const existingCount = await Game.countDocuments({ igdbId: { $in: igdbIds } });
  console.log("게임 " + igdbIds.length + "개 중 " + existingCount + "개는 이미 DB에 있습니다. 없는 게임은 IGDB에서 받습니다.");

  const gamesByKey = new Map();
  for (const [key, igdbId] of Object.entries(GAME_IGDB_IDS)) {
    const game = await gameCatalog.getByIgdbId(igdbId);
    gamesByKey.set(key, game);
  }
  return gamesByKey;
}

// 이름표로 미리 준비한 값을 꺼낸다. 데이터 파일에 오타가 있으면 바로 멈춘다
function pickByKey(itemsByKey, key, label) {
  const item = itemsByKey.get(key);
  if (!item) {
    throw new Error(label + " 이름표를 찾을 수 없습니다: " + key);
  }
  return item;
}

// 한국 시간 기준 오늘에서 며칠 전 날짜를 일지 폼과 같은 UTC 자정 Date로 만든다
function getPlayedOn(daysAgo) {
  const koreaNow = new Date(Date.now() + KOREA_TIME_OFFSET_MS);
  const todayText = koreaNow.toISOString().slice(0, 10);
  const today = new Date(todayText);
  return new Date(today.getTime() - daysAgo * ONE_DAY_MS);
}

async function createAccount(account, passwordHash) {
  return User.create({
    email: account.email,
    nickname: account.nickname,
    passwordHash: passwordHash,
  });
}

// 보유 정보에 출처(manual)를 붙인다. 위시리스트는 빈 배열 그대로다
function buildOwnerships(ownerships) {
  const result = [];
  for (const ownership of ownerships) {
    result.push({
      platform: ownership.platform,
      source: MANUAL_SOURCE,
      playtimeMinutes: ownership.playtimeMinutes,
    });
  }
  return result;
}

// 라이브러리 항목을 하나씩 save()로 만든다. 저장 훅이 플레이 시간 합계와 completedAt을 채운다
async function addLibrary(user, library, gamesByKey) {
  const userGamesByKey = new Map();
  for (const item of library) {
    const game = pickByKey(gamesByKey, item.game, "게임");
    const userGame = await UserGame.create({
      user: user._id,
      game: game._id,
      status: item.status,
      isFullyCompleted: item.isFullyCompleted === true,
      ownerships: buildOwnerships(item.ownerships),
    });
    userGamesByKey.set(item.game, userGame);
  }
  return userGamesByKey;
}

async function addJournal(user, journal, userGamesByKey) {
  for (const entry of journal) {
    const userGame = pickByKey(userGamesByKey, entry.game, "라이브러리");
    await JournalEntry.create({
      user: user._id,
      userGame: userGame._id,
      game: userGame.game,
      title: entry.title,
      body: entry.body,
      playedOn: getPlayedOn(entry.daysAgo),
    });
  }
}

// 평점이나 본문이 없는 리뷰는 그 필드를 비워 둔다 (스키마 검사가 둘 중 하나는 있는지 확인한다)
async function addReviews(user, reviews, userGamesByKey) {
  for (const review of reviews) {
    const userGame = pickByKey(userGamesByKey, review.game, "라이브러리");
    await Review.create({
      user: user._id,
      userGame: userGame._id,
      game: userGame.game,
      rating: review.rating,
      body: review.body,
      isPublic: review.isPublic,
    });
  }
}

// 목표도 save()로 만들어 완료 시각(doneAt)을 저장 훅이 채우게 한다
async function addGoals(user, goals, userGamesByKey) {
  for (const goal of goals) {
    const userGame = pickByKey(userGamesByKey, goal.game, "라이브러리");
    await Goal.create({
      user: user._id,
      userGame: userGame._id,
      game: userGame.game,
      text: goal.text,
      isDone: goal.isDone,
    });
  }
}

// 계정 하나와 그 계정의 기록을 모두 만든다
async function seedAccount(account, passwordHash, gamesByKey) {
  const user = await createAccount(account, passwordHash);
  const userGamesByKey = await addLibrary(user, account.library, gamesByKey);
  await addJournal(user, account.journal, userGamesByKey);
  await addReviews(user, account.reviews, userGamesByKey);
  await addGoals(user, account.goals, userGamesByKey);
  console.log(account.email + " (" + account.nickname + ") 완료");
}

// 데이터 파일 기준으로 만든 개수를 센다
function countSeededItems(gameCount) {
  const counts = { accounts: 0, games: gameCount, library: 0, journal: 0, reviews: 0, goals: 0 };
  for (const account of DEMO_ACCOUNTS) {
    counts.accounts += 1;
    counts.library += account.library.length;
    counts.journal += account.journal.length;
    counts.reviews += account.reviews.length;
    counts.goals += account.goals.length;
  }
  return counts;
}

function printCounts(counts) {
  console.log("계정 " + counts.accounts + "개, 게임 " + counts.games + "개, 라이브러리 항목 " + counts.library + "개");
  console.log("일지 " + counts.journal + "개, 리뷰 " + counts.reviews + "개, 목표 " + counts.goals + "개를 만들었습니다.");
}

async function main() {
  const password = readPassword();
  if (!password) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  await connectDB();
  console.log("시드 대상 DB: " + mongoose.connection.name);

  // IGDB 호출이 실패해도 예전 데이터가 남도록 게임부터 준비한다
  const gamesByKey = await prepareGames();

  const removedCount = await removeOldDemoData();
  console.log("예전 시연 계정 " + removedCount + "개와 그 기록을 지웠습니다.");

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  for (const account of DEMO_ACCOUNTS) {
    await seedAccount(account, passwordHash, gamesByKey);
  }

  printCounts(countSeededItems(gamesByKey.size));
}

main()
  .catch(function (error) {
    console.error("시드 실패: " + error.message);
    process.exitCode = 1;
  })
  .finally(function () {
    return mongoose.disconnect();
  });
