const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const env = require("./env.js");

const SEVEN_DAYS_IN_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

// 세션을 MongoDB의 sessions 컬렉션에 저장한다
const sessionMiddleware = session({
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: env.mongodbUri }),
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: env.nodeEnv === "production", // 운영(HTTPS)에서만 secure 쿠키
    maxAge: SEVEN_DAYS_IN_MILLISECONDS,
  },
});

module.exports = sessionMiddleware;
