const createError = require("http-errors");

const { IGDB_KOREA_REGION } = require("../config/constants");
const Game = require("../models/Game");
const igdbClient = require("./igdbClient");

const GAME_FIELDS =
  "name, cover.image_id, first_release_date, platforms.name, genres.name, summary, " +
  "involved_companies.company.name, involved_companies.developer, involved_companies.publisher";
const SEARCH_GAME_TYPES = "0,8,9"; // 본편, 리메이크, 리마스터
const SEARCH_LIMIT = 20;
const LOCALIZED_SEARCH_FIELDS = "game_localizations.name, game_localizations.region";
const LOCALIZED_FILTER_LIMIT = 20;
const IGDB_IMAGE_BASE_URL = "https://images.igdb.com/igdb/image/upload";
const IGDB_QUERY_LIMIT = 500; // IGDB 쿼리당 최대 건수
const IGDB_STEAM_SOURCE = 1; // external_games의 external_game_source에서 Steam
const STEAM_COVER_BASE_URL = "https://cdn.cloudflare.steamstatic.com/steam/apps/";
const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7일
const DUPLICATE_KEY_ERROR_CODE = 11000;
const IGDB_DATA_ERROR_MESSAGE = "게임 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

// [{ name }] 배열에서 이름만 꺼낸다
function getNames(items) {
  const names = [];
  for (const item of items || []) {
    if (item.name) {
      names.push(item.name);
    }
  }
  return names;
}

// IGDB 게임 응답 하나를 Game 모델의 필드로 바꾼다
function toGameFields(igdbGame) {
  if (!igdbGame.id || !igdbGame.name) {
    throw createError(502, IGDB_DATA_ERROR_MESSAGE);
  }

  const developers = [];
  const publishers = [];
  for (const involved of igdbGame.involved_companies || []) {
    if (!involved.company || !involved.company.name) {
      continue;
    }
    if (involved.developer) {
      developers.push(involved.company.name);
    }
    if (involved.publisher) {
      publishers.push(involved.company.name);
    }
  }

  // first_release_date는 Unix 초 단위다
  let firstReleaseDate = null;
  if (igdbGame.first_release_date) {
    firstReleaseDate = new Date(igdbGame.first_release_date * 1000);
  }

  let coverImageId = null;
  if (igdbGame.cover && igdbGame.cover.image_id) {
    coverImageId = igdbGame.cover.image_id;
  }

  return {
    igdbId: igdbGame.id,
    title: igdbGame.name,
    coverImageId: coverImageId,
    summary: igdbGame.summary || null,
    genres: getNames(igdbGame.genres),
    platforms: getNames(igdbGame.platforms),
    developers: developers,
    publishers: publishers,
    firstReleaseDate: firstReleaseDate,
    metadataSource: "igdb",
  };
}

// 게임의 커버 이미지 주소를 돌려준다. 크기는 "cover_small", "cover_big" 중 하나. 이미지가 없으면 null
function getCoverUrl(game, size) {
  if (game.coverImageId) {
    return IGDB_IMAGE_BASE_URL + "/t_" + size + "/" + game.coverImageId + ".jpg";
  }
  if (game.coverUrl) {
    return game.coverUrl;
  }
  return null;
}

function hasHangul(value) {
  return /\p{Script=Hangul}/u.test(value);
}

// 제목을 비교하기 쉽게 소문자로 바꾸고 글자와 숫자만 남긴다. 띄어쓰기와 문장 부호는 지운다
function compactTitle(value) {
  const lowerCaseValue = value.normalize("NFC").toLowerCase();
  return lowerCaseValue.replace(/[^\p{L}\p{N}]/gu, "");
}

// 제한된 후보에서 띄어쓰기와 문장 부호를 무시하고 비교해 제목이 가까운 순으로 정렬한다
async function searchKoreanTitle(searchTerm) {
  const compactTerm = compactTitle(searchTerm);
  const characters = [...new Set(compactTerm.match(/[\p{L}\p{N}]/gu) || [])].slice(0, LOCALIZED_FILTER_LIMIT);
  if (characters.length === 0) {
    return [];
  }

  // 한 글자씩 찾으면 제목과 검색어의 띄어쓰기 위치가 달라도 후보에 들어온다
  const conditions = characters.map((character) => 'name ~ *"' + character + '"*');
  const localizationBody =
    "fields game, name; where region = " + IGDB_KOREA_REGION +
    " & " + conditions.join(" & ") + "; limit " + IGDB_QUERY_LIMIT + ";";
  const localizations = await igdbClient.query("game_localizations", localizationBody);
  const matches = [];
  for (const localization of localizations) {
    if (!Number.isSafeInteger(localization.game) || localization.game <= 0 ||
        typeof localization.name !== "string") {
      continue;
    }
    const compactName = compactTitle(localization.name);
    const index = compactName.indexOf(compactTerm);
    if (index >= 0) {
      let rank = 2;
      if (compactName === compactTerm) {
        rank = 0;
      } else if (index === 0) {
        rank = 1;
      }
      matches.push({
        igdbId: localization.game,
        localizedTitle: localization.name,
        rank,
      });
    }
  }
  matches.sort((a, b) => a.rank - b.rank);

  const titlesById = new Map();
  for (const match of matches) {
    if (!titlesById.has(match.igdbId)) {
      titlesById.set(match.igdbId, match.localizedTitle);
    }
  }
  const ids = [...titlesById.keys()];
  if (ids.length === 0) {
    return [];
  }

  const gameBody =
    "fields " + GAME_FIELDS + "; where id = (" + ids.join(",") + ") & game_type = (" +
    SEARCH_GAME_TYPES + "); limit " + ids.length + ";";
  const games = await igdbClient.query("games", gameBody);
  const gamesById = new Map(games.map((game) => [game.id, game]));
  const results = [];
  for (const igdbId of ids) {
    const game = gamesById.get(igdbId);
    if (game) {
      results.push(toSearchResult(game, titlesById.get(igdbId)));
    }
    if (results.length === SEARCH_LIMIT) {
      break;
    }
  }
  return results;
}

function toSearchResult(igdbGame, localizedTitle) {
  const fields = toGameFields(igdbGame);
  let releaseYear = null;
  if (fields.firstReleaseDate) {
    releaseYear = fields.firstReleaseDate.getUTCFullYear();
  }
  return {
    igdbId: fields.igdbId,
    title: fields.title,
    localizedTitle: localizedTitle && localizedTitle !== fields.title ? localizedTitle : null,
    coverUrl: getCoverUrl(fields, "cover_small"),
    releaseYear: releaseYear,
  };
}

// 제목으로 IGDB를 검색해 화면용 결과를 돌려준다. DB에는 저장하지 않는다
async function search(keyword) {
  if (typeof keyword !== "string") {
    return [];
  }

  // 따옴표와 역슬래시는 쿼리 문법을 깨뜨리므로 공백으로 바꾼다
  const searchTerm = keyword.replaceAll('"', " ").replaceAll("\\", " ").trim();
  if (!searchTerm) {
    return [];
  }

  if (hasHangul(searchTerm)) {
    return searchKoreanTitle(searchTerm);
  }

  const body =
    'search "' + searchTerm + '"; fields ' + GAME_FIELDS + ", " + LOCALIZED_SEARCH_FIELDS + "; " +
    "where game_type = (" + SEARCH_GAME_TYPES + "); limit " + SEARCH_LIMIT + ";";
  const igdbGames = await igdbClient.query("games", body);

  return igdbGames.map((game) => {
    const title = (game.game_localizations || []).find((item) => (
      item.region === IGDB_KOREA_REGION && typeof item.name === "string" && item.name
    ));
    return toSearchResult(game, title ? title.name : null);
  });
}

// IGDB에서 게임 하나를 받아 Game 필드로 돌려준다
async function fetchGameFields(igdbId) {
  const body = "fields " + GAME_FIELDS + "; where id = " + igdbId + "; limit 1;";
  const igdbGames = await igdbClient.query("games", body);
  if (igdbGames.length === 0) {
    throw createError(404, "게임을 찾을 수 없습니다.");
  }

  const fields = toGameFields(igdbGames[0]);
  fields.metadataFetchedAt = new Date();
  return fields;
}

// igdbId로 Game을 찾고, 없으면 IGDB에서 받아 만든다
async function getByIgdbId(igdbId) {
  const gameId = Number(igdbId);
  if (!Number.isInteger(gameId) || gameId <= 0) {
    throw createError(404, "게임을 찾을 수 없습니다.");
  }

  const cachedGame = await Game.findOne({ igdbId: gameId });
  if (cachedGame) {
    return cachedGame;
  }

  const fields = await fetchGameFields(gameId);
  try {
    return await Game.create(fields);
  } catch (error) {
    // 같은 게임을 동시에 두 번 만들려고 하면 먼저 만들어진 것을 돌려준다
    if (error.code === DUPLICATE_KEY_ERROR_CODE) {
      return Game.findOne({ igdbId: gameId });
    }
    throw error;
  }
}

// 받은 지 7일이 지난 게임 정보를 IGDB에서 다시 받는다. 실패하면 기존 값을 그대로 쓴다
async function refreshIfStale(game) {
  const age = Date.now() - game.metadataFetchedAt.getTime();
  if (!game.igdbId || age < CACHE_MAX_AGE_MS) {
    return game;
  }

  let fields;
  try {
    fields = await fetchGameFields(game.igdbId);
  } catch (error) {
    return game;
  }

  game.set(fields);
  await game.save();
  return game;
}

function splitIntoChunks(items, size) {
  const chunks = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

// appid 목록으로 이미 있는 Game을 한 번에 찾아 appid → Game 대응으로 돌려준다
async function findGamesBySteamAppIds(appIds) {
  const games = await Game.find({ steamAppIds: { $in: appIds } });
  const gamesByAppId = new Map();
  for (const game of games) {
    for (const appId of game.steamAppIds) {
      gamesByAppId.set(appId, game);
    }
  }
  return gamesByAppId;
}

// IGDB external_games로 appid → IGDB 게임 id 대응을 만든다. 여러 개가 걸리면 첫 번째를 쓴다
async function matchSteamAppIds(appIds) {
  const igdbIdsByAppId = new Map();
  for (const chunk of splitIntoChunks(appIds, IGDB_QUERY_LIMIT)) {
    const uids = [];
    for (const appId of chunk) {
      uids.push('"' + appId + '"');
    }
    const body =
      "fields uid, game; where external_game_source = " + IGDB_STEAM_SOURCE +
      " & uid = (" + uids.join(",") + "); limit " + IGDB_QUERY_LIMIT + ";";
    const externalGames = await igdbClient.query("external_games", body);

    for (const externalGame of externalGames) {
      const appId = Number(externalGame.uid);
      if (externalGame.game && !igdbIdsByAppId.has(appId)) {
        igdbIdsByAppId.set(appId, externalGame.game);
      }
    }
  }
  return igdbIdsByAppId;
}

// igdbId 목록으로 이미 있는 Game을 한 번에 찾아 igdbId → Game 대응으로 돌려준다
async function findGamesByIgdbIds(igdbIds) {
  const games = await Game.find({ igdbId: { $in: igdbIds } });
  const gamesByIgdbId = new Map();
  for (const game of games) {
    gamesByIgdbId.set(game.igdbId, game);
  }
  return gamesByIgdbId;
}

// IGDB에서 게임 정보를 한꺼번에 받아 igdbId → Game 필드 대응으로 돌려준다
async function fetchGameFieldsByIgdbIds(igdbIds) {
  const fieldsByIgdbId = new Map();
  for (const chunk of splitIntoChunks(igdbIds, IGDB_QUERY_LIMIT)) {
    const body =
      "fields " + GAME_FIELDS + "; where id = (" + chunk.join(",") + "); limit " + IGDB_QUERY_LIMIT + ";";
    const igdbGames = await igdbClient.query("games", body);

    for (const igdbGame of igdbGames) {
      const fields = toGameFields(igdbGame);
      fields.metadataFetchedAt = new Date();
      fieldsByIgdbId.set(fields.igdbId, fields);
    }
  }
  return fieldsByIgdbId;
}

// IGDB에서 찾지 못한 Steam 게임을 Steam 이름과 커버 주소만으로 만든다
function createSteamOnlyGame(app) {
  return Game.create({
    steamAppIds: [app.appId],
    title: app.name,
    coverUrl: STEAM_COVER_BASE_URL + app.appId + "/library_600x900.jpg",
    metadataSource: "steam",
    metadataFetchedAt: new Date(),
  });
}

// 이미 있는 Game에 appid를 더해 저장한다
async function addSteamAppId(game, appId) {
  if (game.steamAppIds) {
    game.steamAppIds.push(appId);
  } else {
    game.steamAppIds = [appId];
  }
  await game.save();
  return game;
}

// [{ appId, name }]를 받아 appid → Game 대응을 돌려준다. 없는 Game은 IGDB로 매칭해 만든다
async function getBySteamApps(apps) {
  const appIds = [];
  for (const app of apps) {
    appIds.push(app.appId);
  }
  const gamesByAppId = await findGamesBySteamAppIds(appIds);

  const newApps = [];
  for (const app of apps) {
    if (!gamesByAppId.has(app.appId)) {
      newApps.push(app);
    }
  }
  if (newApps.length === 0) {
    return gamesByAppId;
  }

  const newAppIds = [];
  for (const app of newApps) {
    newAppIds.push(app.appId);
  }
  // IGDB 호출이 실패하면 오류를 그대로 던진다. 일시적인 장애로 Steam 이름만 있는 게임을 만들지 않기 위해서다
  const igdbIdsByAppId = await matchSteamAppIds(newAppIds);

  const matchedIgdbIds = [];
  for (const igdbId of igdbIdsByAppId.values()) {
    if (!matchedIgdbIds.includes(igdbId)) {
      matchedIgdbIds.push(igdbId);
    }
  }
  const gamesByIgdbId = await findGamesByIgdbIds(matchedIgdbIds);

  const missingIgdbIds = [];
  for (const igdbId of matchedIgdbIds) {
    if (!gamesByIgdbId.has(igdbId)) {
      missingIgdbIds.push(igdbId);
    }
  }
  const fieldsByIgdbId = await fetchGameFieldsByIgdbIds(missingIgdbIds);

  for (const app of newApps) {
    const igdbId = igdbIdsByAppId.get(app.appId);
    const existingGame = gamesByIgdbId.get(igdbId);
    const fields = fieldsByIgdbId.get(igdbId);

    let game;
    if (existingGame) {
      game = await addSteamAppId(existingGame, app.appId);
    } else if (fields) {
      fields.steamAppIds = [app.appId];
      game = await Game.create(fields);
      gamesByIgdbId.set(igdbId, game);
    } else {
      game = await createSteamOnlyGame(app);
    }
    gamesByAppId.set(app.appId, game);
  }
  return gamesByAppId;
}

module.exports = { search, hasHangul, getByIgdbId, getBySteamApps, refreshIfStale, toGameFields, getCoverUrl };
