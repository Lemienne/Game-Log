// 분을 "12시간 30분" 형태로 바꾼다
function formatPlaytime(minutes) {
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
