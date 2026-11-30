const test = require("node:test");
const assert = require("node:assert");

const { toGameFields, getCoverUrl } = require("../services/gameCatalog");

test("Game 변환: 중첩 응답과 Unix 초를 Game 필드로 변환한다", () => {
  const igdbGame = {
    id: 123,
    name: "게임",
    cover: { image_id: "co123" },
    summary: "게임 소개",
    genres: [{ name: "Adventure" }],
    platforms: [{ name: "PC" }, { name: "Nintendo Switch" }],
    involved_companies: [
      { company: { name: "개발사" }, developer: true },
      { company: { name: "배급사" }, publisher: true },
      { company: { name: "자체 발매사" }, developer: true, publisher: true },
      { company: { name: "기타 참여사" } },
      { developer: true },
    ],
    first_release_date: 1704067200,
  };

  assert.deepStrictEqual(toGameFields(igdbGame), {
    igdbId: 123,
    title: "게임",
    coverImageId: "co123",
    summary: "게임 소개",
    genres: ["Adventure"],
    platforms: ["PC", "Nintendo Switch"],
    developers: ["개발사", "자체 발매사"],
    publishers: ["배급사", "자체 발매사"],
    firstReleaseDate: new Date("2024-01-01T00:00:00Z"),
    metadataSource: "igdb",
  });
});

test("Game 변환: 누락된 선택 필드는 빈 배열 또는 null이 된다", () => {
  assert.deepStrictEqual(toGameFields({ id: 456, name: "출시 예정 게임" }), {
    igdbId: 456,
    title: "출시 예정 게임",
    coverImageId: null,
    summary: null,
    genres: [],
    platforms: [],
    developers: [],
    publishers: [],
    firstReleaseDate: null,
    metadataSource: "igdb",
  });
});

test("Game 변환: IGDB 응답에 ID 또는 제목이 없으면 502를 던진다", () => {
  assert.throws(() => toGameFields({ name: "게임" }), { status: 502 });
  assert.throws(() => toGameFields({ id: 123 }), { status: 502 });
});

test("커버 주소: IGDB 이미지, Steam 주소, 없음 순서로 고른다", () => {
  assert.strictEqual(
    getCoverUrl({ coverImageId: "co123", coverUrl: "https://example.com/a.jpg" }, "cover_big"),
    "https://images.igdb.com/igdb/image/upload/t_cover_big/co123.jpg"
  );
  assert.strictEqual(getCoverUrl({ coverUrl: "https://example.com/a.jpg" }, "cover_big"), "https://example.com/a.jpg");
  assert.strictEqual(getCoverUrl({}, "cover_big"), null);
});
