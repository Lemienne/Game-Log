const createError = require("http-errors");
const UserGame = require("../models/UserGame");

// /library/:id 항목을 로그인한 사용자 조건으로 찾는다. 남의 항목이어도 없는 것과 같이 404로 답한다
async function loadOwnedUserGame(req, res, next) {
  const userGame = await UserGame.findOne({ _id: req.params.id, user: req.user._id });
  if (!userGame) {
    throw createError(404, "라이브러리 항목을 찾을 수 없습니다.");
  }
  req.userGame = userGame;
  next();
}

module.exports = loadOwnedUserGame;
