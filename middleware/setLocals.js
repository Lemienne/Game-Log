const User = require("../models/User");

const navigation = [
  { path: "/", label: "홈", icon: "home" },
  { path: "/library", label: "라이브러리", icon: "library" },
  { path: "/queue", label: "리스트업", icon: "queue" },
  { path: "/journal", label: "기록", icon: "journal" },
  { path: "/account", label: "계정", icon: "account" },
];

const sectionsWithoutNavigation = new Set(["/login", "/signup", "/register"]);

// 세션의 사용자 id로 사용자를 찾는다. 계정이 지워졌으면 세션에서 id를 지운다
async function loadCurrentUser(req) {
  if (!req.session.userId) {
    return null;
  }
  const user = await User.findById(req.session.userId);
  if (!user) {
    delete req.session.userId;
  }
  return user;
}

// 세션의 알림 문구를 한 번만 꺼내고 세션에서는 지운다
function takeFlash(req) {
  const flash = req.session.flash;
  if (flash) {
    delete req.session.flash;
  }
  return flash || null;
}

async function setLocals(req, res, next) {
  const user = await loadCurrentUser(req);
  req.user = user;
  res.locals.currentUser = user;
  res.locals.flash = takeFlash(req);

  const pathname = req.path.replace(/\/+$/, "").toLowerCase() || "/";
  const section = "/" + pathname.split("/")[1];

  res.locals.navigation = navigation;
  // 하단 바에 없는 화면은 가까운 메뉴를 켠다 (통계는 홈, 검색·게임 상세는 라이브러리)
  let navigationSection = section;
  if (section === "/stats") {
    navigationSection = "/";
  } else if (section === "/search" || section === "/games") {
    navigationSection = "/library";
  }
  res.locals.currentSection = navigation.find(({ path }) => path === navigationSection);
  // 라우트가 render할 때 showNavigation: false를 넘겨 메뉴를 숨길 수도 있다
  res.locals.showNavigation = !sectionsWithoutNavigation.has(section);
  res.locals.showSearch = false;
  res.locals.headerBack = null;
  res.locals.headerLabel = null;
  res.locals.headerHref = null;
  // 헤더의 더보기(…) 버튼이 갈 주소. 갈 곳이 있는 화면만 넘긴다
  res.locals.headerMoreHref = null;
  next();
}

module.exports = setLocals;
