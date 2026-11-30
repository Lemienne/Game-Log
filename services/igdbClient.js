const createError = require("http-errors");

const TWITCH_TOKEN_URL = "https://id.twitch.tv/oauth2/token";
const IGDB_BASE_URL = "https://api.igdb.com/v4";
const REQUEST_INTERVAL_MS = 250; // 초당 4회 제한
const RATE_LIMIT_RETRY_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 10000;
const IGDB_ERROR_MESSAGE = "게임 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

// 토큰은 메모리에만 보관한다. 서버가 새로 뜨면 다시 받는다
let accessToken = null;
let tokenExpiresAt = 0;

let lastRequestAt = 0;
let requestQueue = Promise.resolve();

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

// 토큰이 없거나 만료됐으면 Twitch에서 새로 받는다
async function getAccessToken(env) {
  if (accessToken && Date.now() < tokenExpiresAt) {
    return accessToken;
  }

  const body = new URLSearchParams({
    client_id: env.twitchClientId,
    client_secret: env.twitchClientSecret,
    grant_type: "client_credentials",
  });
  const response = await fetch(TWITCH_TOKEN_URL, {
    method: "POST",
    body: body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error("Twitch 토큰 발급에 실패했습니다.");
  }

  const data = await response.json();
  accessToken = data.access_token;
  tokenExpiresAt = Date.now() + data.expires_in * 1000;
  return accessToken;
}

// 직전 요청과 간격을 두고 IGDB에 요청을 한 번 보낸다
async function sendRequest(endpoint, body, env) {
  const waitTime = lastRequestAt + REQUEST_INTERVAL_MS - Date.now();
  if (waitTime > 0) {
    await wait(waitTime);
  }

  const token = await getAccessToken(env);
  lastRequestAt = Date.now();
  return fetch(IGDB_BASE_URL + "/" + endpoint, {
    method: "POST",
    headers: {
      "Client-ID": env.twitchClientId,
      Authorization: "Bearer " + token,
      Accept: "application/json",
    },
    body: body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function runQuery(endpoint, body) {
  // 테스트가 환경 변수 없이 이 파일을 불러올 수 있게 여기서 읽는다
  const env = require("../config/env");
  if (!env.twitchClientId || !env.twitchClientSecret) {
    throw new Error("Twitch 설정이 없습니다.");
  }

  let response = await sendRequest(endpoint, body, env);

  // 토큰이 거부되면 새로 받아 한 번 더 요청한다
  if (response.status === 401) {
    accessToken = null;
    response = await sendRequest(endpoint, body, env);
  }

  // 요청 제한에 걸리면 잠시 뒤 한 번만 다시 요청한다
  if (response.status === 429) {
    await wait(RATE_LIMIT_RETRY_DELAY_MS);
    response = await sendRequest(endpoint, body, env);
  }

  if (!response.ok) {
    throw new Error("IGDB 요청에 실패했습니다. 상태 코드: " + response.status);
  }
  return response.json();
}

// IGDB에 쿼리를 보내고 결과 배열을 돌려준다. 실패하면 502 오류를 던진다
function query(endpoint, body) {
  // 앞선 요청이 끝난 뒤에 실행해서 요청을 한 줄로 세운다
  const request = requestQueue.then(async () => {
    try {
      return await runQuery(endpoint, body);
    } catch (error) {
      console.error(error.message);
      throw createError(502, IGDB_ERROR_MESSAGE);
    }
  });

  // 실패한 요청 뒤에도 다음 요청이 실행되게 한다
  requestQueue = request.catch(() => {});
  return request;
}

module.exports = { query };
