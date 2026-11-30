const test = require("node:test");
const assert = require("node:assert");

const { buildLoginUrl, readSteamId, checkCallbackQuery } = require("../services/steamOpenId");

const BASE_URL = "http://localhost:3000";
const STEAM_ID = "76561197960435530";

function makeCallbackQuery() {
  return {
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.claimed_id": "https://steamcommunity.com/openid/id/" + STEAM_ID,
    "openid.identity": "https://steamcommunity.com/openid/id/" + STEAM_ID,
    "openid.return_to": BASE_URL + "/steam/callback",
    "openid.response_nonce": "2026-11-30T00:00:00Zabc",
    "openid.assoc_handle": "1234567890",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "abc=",
  };
}

test("로그인 주소: Steam OpenID 2.0 파라미터를 담는다", () => {
  const loginUrl = new URL(buildLoginUrl(BASE_URL));
  const params = loginUrl.searchParams;

  assert.strictEqual(loginUrl.origin + loginUrl.pathname, "https://steamcommunity.com/openid/login");
  assert.strictEqual(params.get("openid.ns"), "http://specs.openid.net/auth/2.0");
  assert.strictEqual(params.get("openid.mode"), "checkid_setup");
  assert.strictEqual(params.get("openid.return_to"), "http://localhost:3000/steam/callback");
  assert.strictEqual(params.get("openid.realm"), "http://localhost:3000");
  assert.strictEqual(params.get("openid.identity"), "http://specs.openid.net/auth/2.0/identifier_select");
  assert.strictEqual(params.get("openid.claimed_id"), "http://specs.openid.net/auth/2.0/identifier_select");
});

test("SteamID 읽기: Steam 주소 뒤 숫자 17자리만 SteamID로 본다", () => {
  assert.strictEqual(readSteamId("https://steamcommunity.com/openid/id/" + STEAM_ID), STEAM_ID);

  assert.strictEqual(readSteamId("https://evil.example.com/openid/id/" + STEAM_ID), null);
  assert.strictEqual(readSteamId("http://steamcommunity.com/openid/id/" + STEAM_ID), null);
  assert.strictEqual(readSteamId("https://steamcommunity.com/openid/id/7656119796043553"), null);
  assert.strictEqual(readSteamId("https://steamcommunity.com/openid/id/765611979604355301"), null);
  assert.strictEqual(readSteamId("https://steamcommunity.com/openid/id/" + STEAM_ID + "/"), null);
  assert.strictEqual(readSteamId("https://steamcommunity.com/openid/id/" + STEAM_ID + "abc"), null);
  assert.strictEqual(readSteamId("https://steamcommunity.com/openid/id/7656119796043553a"), null);
  assert.strictEqual(readSteamId(undefined), null);
  assert.strictEqual(readSteamId(["https://steamcommunity.com/openid/id/" + STEAM_ID]), null);
});

test("콜백 형식 검사: 올바른 응답이면 SteamID를 돌려준다", () => {
  assert.strictEqual(checkCallbackQuery(makeCallbackQuery(), BASE_URL), STEAM_ID);
});

test("콜백 형식 검사: 모드, 돌아온 주소, 배열 값이 틀리면 null", () => {
  const cancelled = makeCallbackQuery();
  cancelled["openid.mode"] = "cancel";
  assert.strictEqual(checkCallbackQuery(cancelled, BASE_URL), null);

  const otherReturnTo = makeCallbackQuery();
  otherReturnTo["openid.return_to"] = "http://evil.example.com/steam/callback";
  assert.strictEqual(checkCallbackQuery(otherReturnTo, BASE_URL), null);

  const arrayValue = makeCallbackQuery();
  arrayValue["openid.claimed_id"] = [arrayValue["openid.claimed_id"], arrayValue["openid.claimed_id"]];
  assert.strictEqual(checkCallbackQuery(arrayValue, BASE_URL), null);

  const wrongClaimedId = makeCallbackQuery();
  wrongClaimedId["openid.claimed_id"] = "https://steamcommunity.com/openid/id/123";
  assert.strictEqual(checkCallbackQuery(wrongClaimedId, BASE_URL), null);

  assert.strictEqual(checkCallbackQuery({}, BASE_URL), null);
});
