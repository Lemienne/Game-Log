const { AUTO_SYNC_INTERVAL_HOURS } = require("../services/steamSync");

const KOREA_TIME_OFFSET_MS = 9 * 60 * 60 * 1000; // 한국 시간은 UTC+9
const NEVER_SYNCED_TEXT = "아직 동기화하지 않았습니다";

const LAST_SYNC_STATUS_TEXTS = {
  private_or_empty: "Steam에서 보유 게임을 받지 못했습니다. 보유 게임이 있다면 Steam 프로필의 \"게임 세부 정보\"를 공개로 바꾼 뒤 다시 동기화해 주세요.",
  error: "마지막 동기화가 실패했습니다. 잠시 후 다시 시도해 주세요.",
};

// 날짜를 한국 시간 기준 "2026년 11월 30일 09:05" 형태로 바꾼다
function formatKoreanDateTime(date) {
  const koreaTime = new Date(date.getTime() + KOREA_TIME_OFFSET_MS);
  const year = koreaTime.getUTCFullYear();
  const month = koreaTime.getUTCMonth() + 1;
  const day = koreaTime.getUTCDate();
  const hours = String(koreaTime.getUTCHours()).padStart(2, "0");
  const minutes = String(koreaTime.getUTCMinutes()).padStart(2, "0");
  return year + "년 " + month + "월 " + day + "일 " + hours + ":" + minutes;
}

function buildLastSyncedText(steam) {
  if (!steam.lastSyncedAt) {
    return NEVER_SYNCED_TEXT;
  }
  return "마지막 동기화 · " + formatKoreanDateTime(steam.lastSyncedAt);
}

// 지난 동기화 결과를 건수 또는 안내 문구로 바꾼다. 결과가 없으면 null
function buildLastSyncResultText(steam) {
  if (LAST_SYNC_STATUS_TEXTS[steam.lastSyncStatus]) {
    return LAST_SYNC_STATUS_TEXTS[steam.lastSyncStatus];
  }
  if (steam.lastSyncStatus !== "ok" || !steam.lastSyncSummary) {
    return null;
  }

  const summary = steam.lastSyncSummary;
  return (
    "새로 추가 " + summary.added + "개 · 갱신 " + summary.updated + "개 · " +
    "매칭 실패 " + summary.unmatched + "개"
  );
}

function index(req, res) {
  const user = req.user;
  // 프로필 동그라미에 닉네임 첫 글자를 보여 준다
  const avatarInitial = user.nickname.charAt(0);

  let steamDisplayName = null;
  let lastSyncedText = null;
  let lastSyncResultText = null;
  if (user.steam) {
    // Steam 닉네임이 없으면 SteamID를 대신 보여 준다
    steamDisplayName = user.steam.personaName || user.steam.steamId;
    lastSyncedText = buildLastSyncedText(user.steam);
    lastSyncResultText = buildLastSyncResultText(user.steam);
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
    lastSyncedText,
    lastSyncResultText,
    autoSyncIntervalHours: AUTO_SYNC_INTERVAL_HOURS,
  });
}

module.exports = {
  index,
};
