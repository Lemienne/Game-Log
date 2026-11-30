const createError = require("http-errors");

// 등록되지 않은 경로를 404 오류로 에러 핸들러에 넘긴다
function notFound(req, res, next) {
  next(createError(404, "페이지를 찾을 수 없습니다."));
}

module.exports = notFound;
