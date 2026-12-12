const { AUTO_SYNC_INTERVAL_HOURS } = require("../services/steamSync");
const { formatKoreanDateTime } = require("../services/displayFormat");

const NEVER_SYNCED_TEXT = "아직 동기화하지 않았습니다";

const LAST_SYNC_STATUS_TEXTS = {
  private_or_empty: "Steam에서 보유 게임을 받지 못했습니다. 보유 게임이 있다면 Steam 프로필의 \"게임 세부 정보\"를 공개로 바꾼 뒤 다시 동기화해 주세요.",
  error: "마지막 동기화가 실패했습니다. 잠시 후 다시 시도해 주세요.",
};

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
