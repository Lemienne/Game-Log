const { PLATFORM_LABELS } = require("../config/constants");

const NO_PLAYTIME_TEXT = "아직 플레이하지 않음";
const KOREA_TIME_OFFSET_MS = 9 * 60 * 60 * 1000; // 한국 시간은 UTC+9

// 분을 "12시간 30분" 형태로 바꾼다. 0분이거나 값이 없으면 안내 문구
function formatPlaytime(minutes) {
  if (!minutes) {
    return NO_PLAYTIME_TEXT;
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours === 0) {
    return restMinutes + "분";
  }
  if (restMinutes === 0) {
    return hours + "시간";
  }
  return hours + "시간 " + restMinutes + "분";
}

// 날짜만 저장한 값(UTC 자정)을 "2026년 12월 5일" 형태로 바꾼다. UTC 기준으로 꺼낸다
function formatDateOnly(date) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  return year + "년 " + month + "월 " + day + "일";
}

// 날짜만 저장한 값(UTC 자정)을 연도 없이 "12월 5일" 형태로 바꾼다
function formatMonthDay(date) {
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  return month + "월 " + day + "일";
}

// 날짜만 저장한 값(UTC 자정)을 타일용 "12.05" 형태로 바꾼다
function formatShortDate(date) {
  const month = date.getUTCMonth() + 1;
  const day = String(date.getUTCDate()).padStart(2, "0");
  return month + "." + day;
}

// 시각을 한국 시간 기준 날짜 "2026년 12월 5일"로 바꾼다. 서버 시간대와 상관없이 같다
function formatKoreanDate(date) {
  const koreaTime = new Date(date.getTime() + KOREA_TIME_OFFSET_MS);
  return formatDateOnly(koreaTime);
}

// 시각을 한국 시간 기준 "2026년 12월 5일 09:05" 형태로 바꾼다
function formatKoreanDateTime(date) {
  const koreaTime = new Date(date.getTime() + KOREA_TIME_OFFSET_MS);
  const hours = String(koreaTime.getUTCHours()).padStart(2, "0");
  const minutes = String(koreaTime.getUTCMinutes()).padStart(2, "0");
  return formatDateOnly(koreaTime) + " " + hours + ":" + minutes;
}

// 보유 정보의 플랫폼 이름을 ", "로 이어 한 줄로 만든다. 보유 정보가 없으면 빈 글자
function formatPlatformLabels(ownerships) {
  const labels = [];
  for (const ownership of ownerships) {
    labels.push(PLATFORM_LABELS[ownership.platform]);
  }
  return labels.join(", ");
}

module.exports = {
  formatPlaytime,
  formatDateOnly,
  formatMonthDay,
  formatShortDate,
  formatKoreanDate,
  formatKoreanDateTime,
  formatPlatformLabels,
};
