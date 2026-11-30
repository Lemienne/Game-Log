const env = require("../config/env");

const NOT_FOUND_MESSAGE = "페이지를 찾을 수 없습니다.";
const BAD_REQUEST_MESSAGE = "잘못된 요청입니다.";
const SERVER_ERROR_MESSAGE = "서버에서 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.";

// 오류 종류에 따라 HTTP 상태 코드와 사용자 안내 문구를 정한다
function resolveError(err) {
  if (err && err.name === "CastError" && err.kind === "ObjectId") {
    return { status: 404, message: NOT_FOUND_MESSAGE };
  }

  const status = err && (err.status || err.statusCode);
  if (typeof status === "number" && status >= 400 && status < 500 && err.expose !== false) {
    return {
      status,
      message: err.message || BAD_REQUEST_MESSAGE,
    };
  }

  return { status: 500, message: SERVER_ERROR_MESSAGE };
}

// 모든 예외를 받아 에러 화면 또는 JSON으로 응답한다
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const { status, message } = resolveError(err);

  if (status >= 500) {
    console.error(err);
  }

  res.status(status);

  if (req.accepts(["html", "json"]) === "json") {
    return res.json({ message });
  }

  let stack = "";
  if (env.nodeEnv !== "production" && err && err.stack) {
    stack = err.stack;
  }

  res.render("error", {
    title: status + " 오류",
    status,
    message,
    stack,
  });
}

module.exports = errorHandler;
