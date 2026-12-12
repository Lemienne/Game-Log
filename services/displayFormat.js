const NO_PLAYTIME_TEXT = "아직 플레이하지 않음";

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

module.exports = { formatPlaytime };
