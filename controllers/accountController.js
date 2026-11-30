function index(req, res) {
  const user = req.user;
  // 프로필 동그라미에 닉네임 첫 글자를 보여 준다
  const avatarInitial = user.nickname.charAt(0);

  // Steam 닉네임이 없으면 SteamID를 대신 보여 준다
  let steamDisplayName = null;
  if (user.steam) {
    steamDisplayName = user.steam.personaName || user.steam.steamId;
  }

  res.render("account/index", {
    title: "계정",
    headerLabel: "계정",
    headerHref: "/account",
    nickname: user.nickname,
    email: user.email,
    avatarInitial,
    isSteamLinked: Boolean(user.steam),
    steamDisplayName,
  });
}

module.exports = {
  index,
};
