const createError = require("http-errors");

const Game = require("../models/Game");
const igdbClient = require("./igdbClient");

const GAME_FIELDS =
  "name, cover.image_id, first_release_date, platforms.name, genres.name, summary, " +
  "involved_companies.company.name, involved_companies.developer, involved_companies.publisher";
const SEARCH_GAME_TYPES = "0,8,9"; // 본편, 리메이크, 리마스터
const SEARCH_LIMIT = 20;
const IGDB_IMAGE_BASE_URL = "https://images.igdb.com/igdb/image/upload";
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

  const body =
    'search "' + searchTerm + '"; fields ' + GAME_FIELDS + "; " +
    "where game_type = (" + SEARCH_GAME_TYPES + "); limit " + SEARCH_LIMIT + ";";
  const igdbGames = await igdbClient.query("games", body);

  const results = [];
  for (const igdbGame of igdbGames) {
    const fields = toGameFields(igdbGame);

    let releaseYear = null;
    if (fields.firstReleaseDate) {
      releaseYear = fields.firstReleaseDate.getUTCFullYear();
    }

    results.push({
      igdbId: fields.igdbId,
      title: fields.title,
      coverUrl: getCoverUrl(fields, "cover_small"),
      releaseYear: releaseYear,
    });
  }
  return results;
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

module.exports = { search, getByIgdbId, refreshIfStale, toGameFields, getCoverUrl };
