function formatPlaytime(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return rest + "분";
  return hours + "시간" + (rest ? " " + rest + "분" : "");
}

module.exports = { formatPlaytime };
