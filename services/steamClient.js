const createError = require("http-errors");

const PLAYER_SUMMARIES_URL = "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/";
const OWNED_GAMES_URL = "https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/";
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

// 주소에 API 키가 들어가므로 오류 문구와 로그에 주소를 남기지 않는다
async function requestOwnedGames(steamId, apiKey) {
  const params = new URLSearchParams({
    key: apiKey,
    steamid: steamId,
    include_appinfo: "1",
    include_played_free_games: "1",
  });
  const response = await fetch(OWNED_GAMES_URL + "?" + params.toString(), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error("Steam 보유 게임 조회에 실패했습니다. 상태 코드: " + response.status);
  }
  return response.json();
}

// Steam 보유 게임 하나를 { appId, name, playtimeMinutes, lastPlayedAt } 형태로 바꾼다
function toOwnedGame(steamGame) {
  const ownedGame = {
    appId: steamGame.appid,
    name: steamGame.name || "Steam 앱 " + steamGame.appid,
    playtimeMinutes: steamGame.playtime_forever || 0,
  };

  // rtime_last_played는 Unix 초이고, 플레이한 적 없으면 0이다
  if (steamGame.rtime_last_played) {
    ownedGame.lastPlayedAt = new Date(steamGame.rtime_last_played * 1000);
  }
  return ownedGame;
}

// GetOwnedGames 응답을 보유 게임 배열로 바꾼다. 게임 세부 정보가 비공개면 games가 없어 빈 배열이 된다
function toOwnedGames(data) {
  if (!data || !data.response || !data.response.games) {
    return [];
  }

  const ownedGames = [];
  for (const steamGame of data.response.games) {
    if (Number.isInteger(steamGame.appid)) {
      ownedGames.push(toOwnedGame(steamGame));
    }
  }
  return ownedGames;
}

// 보유 게임 목록을 돌려준다. 비공개면 빈 배열, 실패하면 502 오류를 던진다
async function getOwnedGames(steamId) {
  // 테스트가 환경 변수 없이 이 파일을 불러올 수 있게 여기서 읽는다
  const env = require("../config/env");

  try {
    if (!env.steamApiKey) {
      throw new Error("Steam API 키 설정이 없습니다.");
    }
    const data = await requestOwnedGames(steamId, env.steamApiKey);
    return toOwnedGames(data);
  } catch (error) {
    console.error(error.message);
    throw createError(502, STEAM_ERROR_MESSAGE);
  }
}

module.exports = { getPlayerSummary, getOwnedGames, toOwnedGames };
