const stats = require("../services/stats");
const { formatPlaytime } = require("../services/displayFormat");

async function index(req, res) {
  const summary = await stats.getSummary(req.user._id);
  res.render("stats/index", {
    title: "게임 통계",
    headerBack: "/",
    summary,
    playtimeText: formatPlaytime(summary.playtimeMinutes),
  });
}

module.exports = { index };
