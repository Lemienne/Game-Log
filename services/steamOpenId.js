const STEAM_LOGIN_URL = "https://steamcommunity.com/openid/login";
const OPENID_NAMESPACE = "http://specs.openid.net/auth/2.0";
const IDENTIFIER_SELECT = "http://specs.openid.net/auth/2.0/identifier_select";
const CLAIMED_ID_PREFIX = "https://steamcommunity.com/openid/id/";
const STEAM_ID_PATTERN = /^\d{17}$/;
const CALLBACK_PATH = "/steam/callback";
const REQUEST_TIMEOUT_MS = 10000;

function getCallbackUrl(baseUrl) {
  return new URL(CALLBACK_PATH, baseUrl).href;
}

// Steam 로그인 화면 주소를 만든다. 로그인이 끝나면 Steam이 콜백 주소로 돌려보낸다
function buildLoginUrl(baseUrl) {
  const params = new URLSearchParams({
    "openid.ns": OPENID_NAMESPACE,
    "openid.mode": "checkid_setup",
    "openid.return_to": getCallbackUrl(baseUrl),
    "openid.realm": baseUrl,
    "openid.identity": IDENTIFIER_SELECT,
    "openid.claimed_id": IDENTIFIER_SELECT,
  });
  return STEAM_LOGIN_URL + "?" + params.toString();
}

function isCancelled(query) {
  return query["openid.mode"] === "cancel";
}

// Claimed ID가 Steam 주소 + 숫자 17자리일 때만 SteamID를 돌려준다
function readSteamId(claimedId) {
  if (typeof claimedId !== "string" || !claimedId.startsWith(CLAIMED_ID_PREFIX)) {
    return null;
  }
  const steamId = claimedId.slice(CLAIMED_ID_PREFIX.length);
  if (!STEAM_ID_PATTERN.test(steamId)) {
    return null;
  }
  return steamId;
}

// Steam에 묻기 전에 콜백 값의 형식을 검사한다. 통과하면 SteamID, 아니면 null
function checkCallbackQuery(query, baseUrl) {
  for (const value of Object.values(query)) {
    if (typeof value !== "string") {
      return null;
    }
  }
  if (query["openid.mode"] !== "id_res") {
    return null;
  }
  if (query["openid.return_to"] !== getCallbackUrl(baseUrl)) {
    return null;
  }
  return readSteamId(query["openid.claimed_id"]);
}

// 받은 openid 값을 그대로 Steam에 보내 진짜 Steam 응답인지 확인한다
async function confirmWithSteam(query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name.startsWith("openid.")) {
      params.append(name, value);
    }
  }
  params.set("openid.mode", "check_authentication");

  try {
    const response = await fetch(STEAM_LOGIN_URL, {
      method: "POST",
      body: params,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error("Steam OpenID 재검증 실패. 상태 코드: " + response.status);
      return false;
    }
    const text = await response.text();
    const lines = text.split("\n").map((line) => line.trim());
    return lines.includes("is_valid:true");
  } catch (error) {
    console.error(error.message);
    return false;
  }
}

// 콜백을 검증하고 SteamID 문자열을 돌려준다. 하나라도 실패하면 null
async function verifyCallback(query, baseUrl) {
  const steamId = checkCallbackQuery(query, baseUrl);
  if (!steamId) {
    return null;
  }
  const isValid = await confirmWithSteam(query);
  if (!isValid) {
    return null;
  }
  return steamId;
}

module.exports = {
  buildLoginUrl,
  isCancelled,
  readSteamId,
  checkCallbackQuery,
  verifyCallback,
};
