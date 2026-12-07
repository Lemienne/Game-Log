const gameCatalog = require("../services/gameCatalog");

const IGDB_ERROR_STATUS = 502;

// 쿼리의 검색어를 꺼낸다. 문자열이 아니면(배열 등) 빈 검색어로 본다
function readKeyword(query) {
  if (typeof query.q !== "string") {
    return "";
  }
  return query.q.trim();
}

async function index(req, res) {
  const keyword = readKeyword(req.query);

  let games = [];
  let errorMessage = null;
  if (keyword) {
    try {
      games = await gameCatalog.search(keyword);
    } catch (error) {
      // IGDB 장애만 검색 화면에서 안내하고, 그 밖의 오류는 에러 화면으로 넘긴다
      if (error.status !== IGDB_ERROR_STATUS) {
        throw error;
      }
      errorMessage = error.message;
    }
  }

  res.render("search/index", {
    title: "탐색",
    headerBack: "/library",
    keyword,
    isKoreanSearch: gameCatalog.hasHangul(keyword),
    games,
    errorMessage,
  });
}

module.exports = {
  index,
};
