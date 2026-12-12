const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const { arrangeByIds } = require("../controllers/queueController");

function makeUserGames(count) {
  const userGames = [];
  for (let index = 0; index < count; index++) {
    userGames.push({ _id: new mongoose.Types.ObjectId() });
  }
  return userGames;
}

function idsOf(userGames) {
  const ids = [];
  for (const userGame of userGames) {
    ids.push(userGame._id.toString());
  }
  return ids;
}

test("리스트업 순서: 보낸 id 순서대로 항목을 늘어놓는다", () => {
  const [first, second, third] = makeUserGames(3);
  const ids = idsOf([third, first, second]);

  const arranged = arrangeByIds([first, second, third], ids);

  assert.deepEqual(arranged, [third, first, second]);
});

test("리스트업 순서: 내 예정 항목과 정확히 같은 묶음이 아니면 null", () => {
  const userGames = makeUserGames(3);
  const ids = idsOf(userGames);
  const otherId = new mongoose.Types.ObjectId().toString();

  assert.equal(arrangeByIds(userGames, ids.slice(0, 2)), null);
  assert.equal(arrangeByIds(userGames, [ids[0], ids[0], ids[1]]), null);
  assert.equal(arrangeByIds(userGames, [ids[0], ids[1], otherId]), null);
  assert.equal(arrangeByIds(userGames, [...ids, otherId]), null);
});
