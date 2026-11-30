const createError = require("http-errors");
const express = require("express");
const path = require("path");
const logger = require("morgan");

const connectDB = require("./config/db");
const setLocals = require("./middleware/setLocals");
const indexRouter = require("./routes/index");
const prototypeRouter = require("./routes/prototype");

const app = express();

// view engine setup
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");

app.use(logger("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));
app.use(setLocals);

// 라우터 전에 DB 연결 대기 (실패 시 에러 핸들러로 전달)
app.use(async (req, res, next) => {
  await connectDB();
  next();
});

app.use("/", indexRouter);
app.use("/prototype", prototypeRouter);

// catch 404 and forward to error handler
app.use(function (req, res, next) {
  next(createError(404));
});

// error handler
app.use(function (err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get("env") === "development" ? err : {};

  // render the error page
  res.status(err.status || 500);
  res.render("error", { title: "오류" });
});

module.exports = app;
