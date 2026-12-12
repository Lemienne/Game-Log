const assert = require("node:assert/strict");
const test = require("node:test");
const {
  formatPlaytime,
  formatDateOnly,
  formatMonthDay,
  formatShortDate,
  formatKoreanDate,
  formatKoreanDateTime,
} = require("../services/displayFormat");

test("플레이 시간은 0분이거나 값이 없으면 안내 문구를 보여 준다", () => {
  assert.equal(formatPlaytime(0), "아직 플레이하지 않음");
  assert.equal(formatPlaytime(undefined), "아직 플레이하지 않음");
  assert.equal(formatPlaytime(59), "59분");
  assert.equal(formatPlaytime(60), "1시간");
  assert.equal(formatPlaytime(61), "1시간 1분");
});

test("날짜만 저장한 값은 UTC 기준 날짜로 보여 준다", () => {
  assert.equal(formatDateOnly(new Date("2026-12-05T00:00:00Z")), "2026년 12월 5일");
  assert.equal(formatDateOnly(new Date("2026-01-01T00:00:00Z")), "2026년 1월 1일");
});

test("기록 화면의 날짜 제목과 타일 날짜도 UTC 기준으로 꺼낸다", () => {
  assert.equal(formatMonthDay(new Date("2026-12-11T00:00:00Z")), "12월 11일");
  assert.equal(formatShortDate(new Date("2026-12-11T00:00:00Z")), "12.11");
  assert.equal(formatShortDate(new Date("2026-03-05T00:00:00Z")), "3.05");
});

test("시각은 한국 시간 기준 날짜로 보여 준다", () => {
  // UTC 14:59는 한국 23:59라 같은 날, UTC 15:00은 한국 다음 날 0시
  assert.equal(formatKoreanDate(new Date("2026-12-04T14:59:00Z")), "2026년 12월 4일");
  assert.equal(formatKoreanDate(new Date("2026-12-04T15:00:00Z")), "2026년 12월 5일");
  // 한국에서 해가 바뀌는 순간
  assert.equal(formatKoreanDate(new Date("2025-12-31T15:00:00Z")), "2026년 1월 1일");
});

test("동기화 시각은 한국 시간 기준 날짜와 시:분으로 보여 준다", () => {
  assert.equal(formatKoreanDateTime(new Date("2026-12-04T15:05:00Z")), "2026년 12월 5일 00:05");
  assert.equal(formatKoreanDateTime(new Date("2026-12-05T00:00:00Z")), "2026년 12월 5일 09:00");
});
