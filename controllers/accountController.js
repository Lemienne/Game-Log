function index(req, res) {
  const user = req.user;
  // 프로필 동그라미에 닉네임 첫 글자를 보여 준다
  const avatarInitial = user.nickname.charAt(0);

  res.render("account/index", {
    title: "계정",
    headerLabel: "계정",
    headerHref: "/account",
    nickname: user.nickname,
    email: user.email,
    avatarInitial,
  });
}

module.exports = {
  index,
};
