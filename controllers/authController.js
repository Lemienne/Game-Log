const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { PASSWORD_MIN_LENGTH } = require("../config/constants");

const BCRYPT_SALT_ROUNDS = 10;
const PASSWORD_LENGTH_MESSAGE = `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
const DUPLICATE_EMAIL_MESSAGE = "이미 가입된 이메일입니다.";
const LOGIN_FAILED_MESSAGE = "이메일 또는 비밀번호가 올바르지 않습니다.";
const SIGNUP_WELCOME_MESSAGE = "가입을 환영합니다.";

// 문자열이 아닌 값(객체 등)은 빈 문자열로 바꿔 쿼리 연산자 주입을 막는다
function readText(value) {
  if (typeof value === "string") {
    return value;
  }
  return "";
}

function renderSignupForm(res, status, values, errors) {
  res.status(status).render("auth/signup", {
    title: "회원가입",
    headerLabel: "Game Log",
    headerHref: "/",
    passwordMinLength: PASSWORD_MIN_LENGTH,
    values,
    errors,
  });
}

function renderLoginForm(res, status, values, errors) {
  res.status(status).render("auth/login", {
    title: "로그인",
    headerLabel: "Game Log",
    headerHref: "/",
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

function showSignup(req, res) {
  if (req.session.userId) {
    return res.redirect("/");
  }
  renderSignupForm(res, 200, { email: "", nickname: "" }, []);
}

async function signup(req, res, next) {
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const email = readText(body.email);
  const password = readText(body.password);
  const nickname = readText(body.nickname);
  const values = { email, nickname };

  if (password.length < PASSWORD_MIN_LENGTH) {
    return renderSignupForm(res, 400, values, [PASSWORD_LENGTH_MESSAGE]);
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
    return renderSignupForm(res, 400, values, messages);
  }

  startUserSession(req, user._id.toString(), SIGNUP_WELCOME_MESSAGE, function (err) {
    if (err) {
      return next(err);
    }
    res.redirect("/");
  });
}

function showLogin(req, res) {
  if (req.session.userId) {
    return res.redirect("/");
  }
  renderLoginForm(res, 200, { email: "" }, []);
}

async function login(req, res, next) {
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const email = readText(body.email);
  const password = readText(body.password);

  const user = await findUserByLogin(email, password);
  if (!user) {
    return renderLoginForm(res, 400, { email }, [LOGIN_FAILED_MESSAGE]);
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
