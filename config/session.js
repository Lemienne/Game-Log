const session = require("express-session");
const mongoose = require("mongoose");
const { MongoStore } = require("connect-mongo");
const env = require("./env.js");

const SEVEN_DAYS_IN_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

// 처음 요청이 올 때 한 번만 만들고 그 뒤로는 재사용한다
let expressSession = null;

// 세션을 mongoose와 같은 연결로 MongoDB의 sessions 컬렉션에 저장한다
function createExpressSession() {
  return session({
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ client: mongoose.connection.getClient() }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.nodeEnv === "production", // 운영(HTTPS)에서만 secure 쿠키
      maxAge: SEVEN_DAYS_IN_MILLISECONDS,
    },
  });
}

// DB 연결이 끝난 뒤에 불려야 연결된 client로 세션 저장소를 만든다
function sessionMiddleware(req, res, next) {
  if (!expressSession) {
    expressSession = createExpressSession();
  }
  expressSession(req, res, next);
}

module.exports = sessionMiddleware;
