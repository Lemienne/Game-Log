// 세션에 사용자 id가 없으면 로그인 화면으로 보낸다
function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.redirect("/login");
  }
  next();
}

module.exports = requireAuth;
