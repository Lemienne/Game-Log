const JournalEntry = require("../models/JournalEntry");
const journalController = require("./journalController");
const goalController = require("./goalController");
const reviewController = require("./reviewController");
const quickJournalController = require("./quickJournalController");
const { formatMonthDay } = require("../services/displayFormat");

// 기록 화면의 탭. 값은 views/journal/tabs/ 아래 파일 이름과 같다
const RECORD_TABS = [
  { value: "journal", label: "플레이 일지" },
  { value: "goals", label: "목표 노트" },
  { value: "reviews", label: "리뷰" },
];
const DEFAULT_RECORD_TAB = "journal";

// 가장 최근 날짜의 일지를 큰 카드(views/partials/journalEntry.ejs)에 출력할 값으로 바꾼다
function buildRecordCard(entry) {
  return {
    gameTitle: entry.game.title,
    gameHref: "/games/" + entry.game._id,
    title: entry.title,
    body: entry.body,
    editHref: journalController.getEditHref(entry),
  };
}

// 연결된 게임이 지워진 일지는 화면에 그릴 수 없으므로 뺀다
function removeMissingGames(entries) {
  const result = [];
  for (const entry of entries) {
    if (entry.game) {
      result.push(entry);
    }
  }
  return result;
}

// 기록 화면의 일지 탭. 가장 최근 플레이 날짜의 일지는 큰 카드로, 나머지는 타일로 나눈다
async function buildJournalTab(userId) {
  const entries = await JournalEntry.find({ user: userId })
    .sort({ playedOn: -1, createdAt: -1 })
    .populate("game");
  const goals = await goalController.buildPendingGoals(userId);
  const quickJournalGames = await quickJournalController.buildQuickJournalGames(userId);

  // 탭 위의 빠른 목록: 플레이 중 게임 다음에 예정 게임을 잇는다
  const quickGames = quickJournalGames.playing.concat(quickJournalGames.queue);

  const visibleEntries = removeMissingGames(entries);
  let latestDateText = null;
  const latestCards = [];
  const olderNotes = [];
  if (visibleEntries.length > 0) {
    const latestPlayedOn = visibleEntries[0].playedOn;
    latestDateText = formatMonthDay(latestPlayedOn);
    for (const entry of visibleEntries) {
      if (entry.playedOn.getTime() === latestPlayedOn.getTime()) {
        latestCards.push(buildRecordCard(entry));
      } else {
        const editHref = journalController.getEditHref(entry);
        olderNotes.push(journalController.buildNoteTile(entry, entry.game.title, editHref));
      }
    }
  }

  return { quickGames, latestDateText, latestCards, olderNotes, goals };
}

// 쿼리의 tab 값을 읽는다. 문자열이 아니거나 모르는 값이면 일지 탭으로 본다
function readRecordTab(value) {
  if (typeof value !== "string") {
    return DEFAULT_RECORD_TAB;
  }
  for (const tab of RECORD_TABS) {
    if (tab.value === value) {
      return tab.value;
    }
  }
  return DEFAULT_RECORD_TAB;
}

function buildRecordTabLinks(currentTab) {
  const links = [];
  for (const tab of RECORD_TABS) {
    links.push({
      label: tab.label,
      href: "/journal?tab=" + tab.value,
      isCurrent: tab.value === currentTab,
    });
  }
  return links;
}

// 고른 탭에 보여 줄 값을 만든다. 탭마다 로그인 사용자의 데이터만 한 번씩 조회한다
async function buildRecordTabData(tab, userId) {
  if (tab === "goals") {
    return goalController.buildGoalNotes(userId);
  }
  if (tab === "reviews") {
    const reviews = await reviewController.buildMyReviewRows(userId);
    return { reviews };
  }
  return buildJournalTab(userId);
}

// 기록 화면: 플레이 일지, 목표 노트, 리뷰 탭을 ?tab= 쿼리로 고른다
async function index(req, res) {
  const tab = readRecordTab(req.query.tab);

  const tabData = await buildRecordTabData(tab, req.user._id);

  res.render("journal/index", {
    title: "기록",
    headerLabel: "기록",
    headerHref: "/journal",
    showSearch: true,
    tab,
    tabLinks: buildRecordTabLinks(tab),
    tabData,
  });
}

module.exports = { index };
