const express = require("express");
const path = require("path");
const logger = require("morgan");
const methodOverride = require("method-override");

const env = require("./config/env");
const connectDB = require("./config/db");
const sessionMiddleware = require("./config/session");
const setLocals = require("./middleware/setLocals");
const requireAuth = require("./middleware/requireAuth");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");
const authRouter = require("./routes/auth");
const indexRouter = require("./routes/index");
const accountRouter = require("./routes/account");
const libraryRouter = require("./routes/library");
const queueRouter = require("./routes/queue");
const searchRouter = require("./routes/search");
const gamesRouter = require("./routes/games");
const goalsRouter = require("./routes/goals");
const steamRouter = require("./routes/steam");
const journalRouter = require("./routes/journal");
const statsRouter = require("./routes/stats");

const app = express();

// 운영(Vercel)에서는 프록시 뒤에 있으므로 secure 쿠키를 위해 프록시를 신뢰한다
if (env.nodeEnv === "production") {
  app.set("trust proxy", 1);
}

// 화면은 views 폴더의 EJS 파일로 그린다
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");

app.use(logger("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
// 폼의 ?_method=PUT 같은 값을 보고 요청 메서드를 바꾼다
app.use(methodOverride("_method"));
app.use(express.static(path.join(__dirname, "public")));

// 라우터 전에 DB 연결 대기 (실패 시 세션 없이 에러 핸들러로 전달)
app.use(async (req, res, next) => {
  await connectDB();
  next();
});

// 세션 저장소가 mongoose 연결을 함께 쓰므로 DB 연결 대기 뒤에 둔다
app.use(sessionMiddleware);

// 현재 사용자를 DB에서 찾으므로 DB 연결 대기 뒤에 둔다
app.use(setLocals);

// 로그인 없이 열 수 있는 경로
app.use("/", authRouter);

// 이 아래 경로는 모두 로그인이 필요하다
app.use(requireAuth);
app.use("/", indexRouter);
app.use("/account", accountRouter);
app.use("/library", libraryRouter);
app.use("/queue", queueRouter);
app.use("/search", searchRouter);
app.use("/games", gamesRouter);
app.use("/goals", goalsRouter);
app.use("/steam", steamRouter);
app.use("/journal", journalRouter);
app.use("/stats", statsRouter);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
