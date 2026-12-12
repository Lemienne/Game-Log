const createError = require("http-errors");
const { applyStatusChange, needsOwnedPlatform, getValidationMessages } = require("./libraryController");
const { STATUSES, STATUS_LABELS } = require("../config/constants");

const GAMES_PATH = "/library/games";
const INVALID_STATUS_MESSAGE = "알 수 없는 상태입니다.";

// 한글 음절 범위와 받침 계산에 쓰는 값 (유니코드 한글 음절은 받침 28가지씩 차례로 놓여 있다)
const HANGUL_FIRST_CODE = 0xac00;
const HANGUL_LAST_CODE = 0xd7a3;
const FINAL_CONSONANT_COUNT = 28;
const RIEUL_FINAL_CONSONANT = 8;

// 문자열이 아닌 값(객체 등)은 빈 문자열로 바꾼다
function readText(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
}

// 돌아갈 주소는 라이브러리 목록만 허용한다. 그 밖의 값은 목록 첫 화면으로 바꾼다
function readReturnHref(value) {
  const href = readText(value);
  if (href === GAMES_PATH || href.startsWith(GAMES_PATH + "?")) {
    return href;
  }
  return GAMES_PATH;
}

// 끝 글자에 받침이 있으면 "으로", 받침이 없거나 ㄹ 받침이면 "로"를 붙인다
function addToParticle(word) {
  const lastCode = word.charCodeAt(word.length - 1);
  if (lastCode < HANGUL_FIRST_CODE || lastCode > HANGUL_LAST_CODE) {
    return word + "(으)로";
  }
  const finalConsonant = (lastCode - HANGUL_FIRST_CODE) % FINAL_CONSONANT_COUNT;
  if (finalConsonant === 0 || finalConsonant === RIEUL_FINAL_CONSONANT) {
    return word + "로";
  }
  return word + "으로";
}

function getStatusWithParticle(status) {
  return addToParticle(STATUS_LABELS[status]);
}

function getEditHref(userGame) {
  return "/library/" + userGame._id + "/edit";
}

function buildChangedMessage(status) {
  return "상태를 " + getStatusWithParticle(status) + " 바꿨습니다.";
}

function buildPlatformNeededMessage(status) {
  return getStatusWithParticle(status) + " 바꾸려면 보유 플랫폼이 필요합니다. 플랫폼을 고르고 상태를 바꿔 주세요.";
}

// 목록 한 행의 상태 메뉴에서 고른 상태로 바꾼다. 규칙은 수정 폼(update)과 같다
async function updateStatus(req, res) {
  const userGame = req.userGame;
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const status = readText(body.status);
  const returnHref = readReturnHref(body.returnTo);

  if (!STATUSES.includes(status)) {
    throw createError(400, INVALID_STATUS_MESSAGE);
  }

  const errors = applyStatusChange(userGame, status);
  // 플랫폼이 없어 못 바꾸면 수정 화면에서 플랫폼을 고르게 한다
  if (needsOwnedPlatform(errors)) {
    req.session.flash = buildPlatformNeededMessage(status);
    return res.redirect(getEditHref(userGame));
  }
  if (errors.length > 0) {
    req.session.flash = errors.join(" ");
    return res.redirect(returnHref);
  }

  // 합계와 완료 시각은 저장 훅이 계산하므로 save()로 저장한다
  try {
    await userGame.save();
  } catch (err) {
    if (err.name !== "ValidationError") {
      throw err;
    }
    req.session.flash = getValidationMessages(err).join(" ");
    return res.redirect(returnHref);
  }

  req.session.flash = buildChangedMessage(status);
  res.redirect(returnHref);
}

module.exports = {
  updateStatus,
};
