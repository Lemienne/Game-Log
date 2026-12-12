const stats = require("../services/stats");
const { formatPlaytime } = require("../services/displayFormat");

// 로그인한 사용자의 요약, 장르 분포, 플랫폼 분포를 차례로 집계해 보여 준다
async function index(req, res) {
  const userId = req.user._id;

  const summary = await stats.getSummary(userId);
  summary.genres = await stats.getGenreBreakdown(userId);
  summary.platforms = await stats.getPlatformBreakdown(userId);

  res.render("stats/index", {
    title: "게임 통계",
    headerBack: "/",
    showSearch: true,
    summary,
    playtimeText: formatPlaytime(summary.playtimeMinutes),
  });
}

module.exports = { index };
