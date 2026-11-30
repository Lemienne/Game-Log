const createError = require("http-errors");

const PLAYER_SUMMARIES_URL = "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/";
const REQUEST_TIMEOUT_MS = 10000;
const STEAM_ERROR_MESSAGE = "Steam 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

// 주소에 API 키가 들어가므로 오류 문구와 로그에 주소를 남기지 않는다
async function requestPlayer(steamId, apiKey) {
  const params = new URLSearchParams({ key: apiKey, steamids: steamId });
  const response = await fetch(PLAYER_SUMMARIES_URL + "?" + params.toString(), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error("Steam 사용자 조회에 실패했습니다. 상태 코드: " + response.status);
  }

  const data = await response.json();
  const players = data.response.players;
  if (players.length === 0) {
    throw new Error("Steam 사용자를 찾지 못했습니다.");
  }
  return players[0];
}

// Steam 닉네임을 { personaName } 형태로 돌려준다. 실패하면 502 오류를 던진다
async function getPlayerSummary(steamId) {
  // 테스트가 환경 변수 없이 이 파일을 불러올 수 있게 여기서 읽는다
  const env = require("../config/env");

  try {
    if (!env.steamApiKey) {
      throw new Error("Steam API 키 설정이 없습니다.");
    }
    const player = await requestPlayer(steamId, env.steamApiKey);
    return { personaName: player.personaname };
  } catch (error) {
    console.error(error.message);
    throw createError(502, STEAM_ERROR_MESSAGE);
  }
}

module.exports = { getPlayerSummary };
