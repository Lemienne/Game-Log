const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Game = require("../models/Game");
const { getCoverUrl } = require("../services/gameCatalog");
const { PASSWORD_MIN_LENGTH, LOGIN_POSTER_IGDB_IDS, LOGIN_POSTER_COUNT } = require("../config/constants");

const BCRYPT_SALT_ROUNDS = 10;
const PASSWORD_LENGTH_MESSAGE = `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
const DUPLICATE_EMAIL_MESSAGE = "이미 가입된 이메일입니다.";
const LOGIN_FAILED_MESSAGE = "이메일 또는 비밀번호가 올바르지 않습니다.";
const SIGNUP_WELCOME_MESSAGE = "가입을 환영합니다.";
const POSTER_COVER_SIZE = "cover_big";

// 문자열이 아닌 값(객체 등)은 빈 문자열로 바꿔 쿼리 연산자 주입을 막는다
function readText(value) {
  if (typeof value === "string") {
    return value;
  }
  return "";
}

// 배열을 무작위 순서로 섞은 새 배열을 돌려준다 (피셔-예이츠 방식)
function shuffle(items) {
  const shuffledItems = items.slice();
  for (let index = shuffledItems.length - 1; index > 0; index--) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    const temporary = shuffledItems[index];
    shuffledItems[index] = shuffledItems[randomIndex];
    shuffledItems[randomIndex] = temporary;
  }
  return shuffledItems;
}

// 후보 게임 중 커버가 있는 것을 무작위로 골라 { title, coverUrl } 목록으로 돌려준다
async function findLoginPosters() {
  const games = await Game.find({ igdbId: { $in: LOGIN_POSTER_IGDB_IDS } });
  const shuffledGames = shuffle(games);

  const posters = [];
  for (const game of shuffledGames) {
    if (posters.length === LOGIN_POSTER_COUNT) {
      break;
    }
    const coverUrl = getCoverUrl(game, POSTER_COVER_SIZE);
    if (coverUrl) {
      posters.push({ title: game.title, coverUrl: coverUrl });
    }
  }
  return posters;
}

async function renderSignupForm(res, status, values, errors) {
  const posters = await findLoginPosters();
  res.status(status).render("auth/signup", {
    title: "회원가입",
    headerLabel: "Game Log",
    headerHref: "/",
    passwordMinLength: PASSWORD_MIN_LENGTH,
    posters,
    values,
    errors,
  });
}

async function renderLoginForm(res, status, values, errors) {
  const posters = await findLoginPosters();
  res.status(status).render("auth/login", {
    title: "로그인",
    headerLabel: "Game Log",
    headerHref: "/",
    posters,
    values,
    errors,
  });
}

// 가입 중 난 오류를 화면용 문구 목록으로 바꾼다. 처리할 수 없는 오류면 null
function getSignupErrorMessages(err) {
  if (err.name === "ValidationError") {
    const messages = [];
    for (const fieldError of Object.values(err.errors)) {
      messages.push(fieldError.message);
    }
    return messages;
  }
  if (err.code === 11000) {
    return [DUPLICATE_EMAIL_MESSAGE];
  }
  return null;
}

// 이메일과 비밀번호가 맞는 사용자를 찾는다. 하나라도 틀리면 null
async function findUserByLogin(email, password) {
  if (!email || !password) {
    return null;
  }
  const user = await User.findOne({ email });
  if (!user) {
    return null;
  }
  const isPasswordCorrect = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordCorrect) {
    return null;
  }
  return user;
}

// 세션 고정을 막기 위해 새 세션을 발급하고, 저장이 끝나면 done을 부른다
function startUserSession(req, userId, flash, done) {
  req.session.regenerate(function (regenerateError) {
    if (regenerateError) {
      return done(regenerateError);
    }
    req.session.userId = userId;
    if (flash) {
      req.session.flash = flash;
    }
    req.session.save(done);
  });
}

async function showSignup(req, res) {
  if (req.session.userId) {
    return res.redirect("/");
  }
  await renderSignupForm(res, 200, { email: "", nickname: "" }, []);
}

async function signup(req, res, next) {
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const email = readText(body.email);
  const password = readText(body.password);
  const nickname = readText(body.nickname);
  const values = { email, nickname };

  if (password.length < PASSWORD_MIN_LENGTH) {
    return await renderSignupForm(res, 400, values, [PASSWORD_LENGTH_MESSAGE]);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  let user;
  try {
    user = await User.create({ email, nickname, passwordHash });
  } catch (err) {
    const messages = getSignupErrorMessages(err);
    if (!messages) {
      throw err;
    }
    return await renderSignupForm(res, 400, values, messages);
  }

  startUserSession(req, user._id.toString(), SIGNUP_WELCOME_MESSAGE, function (err) {
    if (err) {
      return next(err);
    }
    res.redirect("/");
  });
}

async function showLogin(req, res) {
  if (req.session.userId) {
    return res.redirect("/");
  }
  await renderLoginForm(res, 200, { email: "" }, []);
}

async function login(req, res, next) {
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const email = readText(body.email);
  const password = readText(body.password);

  const user = await findUserByLogin(email, password);
  if (!user) {
    return await renderLoginForm(res, 400, { email }, [LOGIN_FAILED_MESSAGE]);
  }

  startUserSession(req, user._id.toString(), null, function (err) {
    if (err) {
      return next(err);
    }
    res.redirect("/");
  });
}

function logout(req, res, next) {
  // 세션을 저장소에서 지운 뒤 로그인 화면으로 보낸다
  req.session.destroy(function (err) {
    if (err) {
      return next(err);
    }
    res.redirect("/login");
  });
}

module.exports = {
  showSignup,
  signup,
  showLogin,
  login,
  logout,
};
