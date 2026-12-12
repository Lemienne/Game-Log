const createError = require("http-errors");
const Game = require("../models/Game");
const Review = require("../models/Review");
const { formatKoreanDate } = require("../services/displayFormat");
const { getCoverUrl } = require("../services/gameCatalog");

const RATING_MIN = 0.5;
const RATING_MAX = 5;
const RATING_STEP = 0.5;

const GAME_NOT_FOUND_MESSAGE = "게임을 찾을 수 없습니다.";
const RATING_NUMBER_MESSAGE = "평점은 숫자로 골라 주세요.";
const DUPLICATE_REVIEW_MESSAGE = "이미 저장된 리뷰가 있습니다. 다시 저장해 주세요.";
const SAVED_MESSAGE = "리뷰를 저장했습니다.";
const DELETED_MESSAGE = "리뷰를 삭제했습니다.";
const UNRATED_TEXT = "미평가";
const NOT_RATED_YET_TEXT = "아직 평가하지 않음";
const MY_RATING_PREFIX = "내 평점 ";
const STAR_CLASS_PREFIX = "rating-stars--";
const PUBLIC_TEXT = "공개";
const PRIVATE_TEXT = "비공개";
const BODY_PREVIEW_LENGTH = 60;
const COVER_SIZE = "cover_big";

// 문자열이 아닌 값(배열, 객체 등)은 빈 문자열로 바꿔 쿼리 연산자 주입을 막는다
function readText(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  return "";
}

// 폼 본문을 읽는다. 평점은 사용자가 고른 글자 그대로 둔다
function readReviewForm(body) {
  return {
    rating: readText(body.rating),
    body: readText(body.body),
    isPublic: body.isPublic === "on",
  };
}

// 저장된 리뷰를 폼에 채울 값으로 바꾼다. 리뷰가 없으면 빈 폼이고 공개가 기본이다
function getSavedFormValues(review) {
  if (!review) {
    return { rating: "", body: "", isPublic: true };
  }
  let rating = "";
  if (review.rating != null) {
    rating = String(review.rating);
  }
  return {
    rating,
    body: review.body || "",
    isPublic: review.isPublic,
  };
}

// 평점 글자를 숫자로 바꾼다. 빈 값은 미평가(undefined), 숫자가 아니면 NaN
function toRating(text) {
  if (text === "") {
    return undefined;
  }
  return Number(text);
}

// "미평가" 다음에 0.5부터 5까지 0.5 단위 선택지를 만든다
function buildRatingOptions() {
  const options = [{ value: "", label: UNRATED_TEXT }];
  for (let rating = RATING_MIN; rating <= RATING_MAX; rating += RATING_STEP) {
    options.push({ value: String(rating), label: String(rating) });
  }
  return options;
}

function formatRating(rating) {
  if (rating == null) {
    return UNRATED_TEXT;
  }
  return rating + " / " + RATING_MAX;
}

// 별 표시 칸의 클래스. 0.5점마다 한 단계씩 0~10단계로 채운다
function getStarClass(rating) {
  let level = 0;
  if (rating != null) {
    level = Math.round(rating / RATING_STEP);
  }
  return STAR_CLASS_PREFIX + level;
}

// 평점을 별 클래스와 "4.5 / 5" 글자로 바꾼다 (views/partials/ratingStars.ejs)
function buildRatingDisplay(rating) {
  return {
    starClass: getStarClass(rating),
    ratingText: formatRating(rating),
  };
}

// 게임 상세 위쪽의 "내 평점". 리뷰가 없거나 미평가면 안내 문구만 보여 준다
async function buildMyRating(userGame) {
  const review = await Review.findOne({ user: userGame.user, userGame: userGame._id });
  if (!review || review.rating == null) {
    return { starClass: getStarClass(null), ratingText: NOT_RATED_YET_TEXT };
  }
  return {
    starClass: getStarClass(review.rating),
    ratingText: MY_RATING_PREFIX + formatRating(review.rating),
  };
}

function getReviewTabHref(userGame) {
  return "/games/" + userGame.game + "?tab=review#records";
}

function getValidationMessages(err) {
  const messages = [];
  for (const fieldError of Object.values(err.errors)) {
    messages.push(fieldError.message);
  }
  return messages;
}

// 리뷰 탭과 실패 화면이 함께 쓰는 폼 값 (views/partials/reviewForm.ejs)
function buildReviewForm(userGame, values, errors) {
  return {
    action: "/library/" + userGame._id + "/review?_method=PUT",
    ratingOptions: buildRatingOptions(),
    values,
    errors,
  };
}

// 게임 상세의 리뷰 탭에 보여 줄 값을 만든다
async function buildReviewTab(userGame) {
  const review = await Review.findOne({ user: userGame.user, userGame: userGame._id });

  return {
    hasReview: Boolean(review),
    deleteAction: "/library/" + userGame._id + "/review?_method=DELETE",
    reviewForm: buildReviewForm(userGame, getSavedFormValues(review), []),
  };
}

// 리뷰 본문이 길면 앞부분만 잘라 "…"을 붙인다
function buildBodyPreview(body) {
  if (!body) {
    return "";
  }
  if (body.length > BODY_PREVIEW_LENGTH) {
    return body.slice(0, BODY_PREVIEW_LENGTH) + "…";
  }
  return body;
}

// 리뷰 하나를 기록 화면의 게임 행에 바로 출력할 값으로 바꾼다 (views/partials/gameRow.ejs)
function toMyReviewRow(review) {
  const rating = buildRatingDisplay(review.rating);
  let publicText = PRIVATE_TEXT;
  if (review.isPublic) {
    publicText = PUBLIC_TEXT;
  }

  return {
    title: review.game.title,
    href: "/games/" + review.game._id + "?tab=review#records",
    coverUrl: getCoverUrl(review.game, COVER_SIZE),
    starClass: rating.starClass,
    metaText: rating.ratingText + " · " + publicText,
    detailText: buildBodyPreview(review.body),
  };
}

// 기록 화면의 리뷰 탭. 내 리뷰를 최근 수정순으로 보여 주고, 게임이 지워진 리뷰는 뺀다
async function buildMyReviewRows(userId) {
  const reviews = await Review.find({ user: userId })
    .sort({ updatedAt: -1, _id: -1 })
    .populate("game")
    .lean();

  const rows = [];
  for (const review of reviews) {
    if (review.game) {
      rows.push(toMyReviewRow(review));
    }
  }
  return rows;
}

// 작성자 계정이 지워진 리뷰는 닉네임을 보여 줄 수 없으므로 뺀다
function removeMissingAuthors(reviews) {
  const result = [];
  for (const review of reviews) {
    if (review.user) {
      result.push(review);
    }
  }
  return result;
}

// 평점이 있는 리뷰만으로 평균(소수 첫째 자리)과 평가 수를 구한다
function summarizeRatings(reviews) {
  let total = 0;
  let count = 0;
  for (const review of reviews) {
    if (review.rating != null) {
      total += review.rating;
      count += 1;
    }
  }
  if (count === 0) {
    return { averageText: null, count };
  }
  const average = Math.round((total / count) * 10) / 10;
  return { averageText: average.toFixed(1), count };
}

// 다른 사용자의 리뷰만 화면에 바로 출력할 값으로 바꾼다
function toOtherReviewItems(reviews, userId) {
  const items = [];
  for (const review of reviews) {
    if (review.user._id.equals(userId)) {
      continue;
    }
    items.push({
      nickname: review.user.nickname,
      ratingText: formatRating(review.rating),
      body: review.body || "",
      createdText: formatKoreanDate(review.createdAt),
    });
  }
  return items;
}

// 게임 상세의 공개 리뷰 영역. 작성자는 닉네임만 꺼낸다
async function buildPublicReviewSection(gameId, userId) {
  const reviews = await Review.find({ game: gameId, isPublic: true })
    .sort({ updatedAt: -1 })
    .populate("user", "nickname");

  const visibleReviews = removeMissingAuthors(reviews);
  const summary = summarizeRatings(visibleReviews);

  return {
    averageText: summary.averageText,
    ratingCount: summary.count,
    items: toOtherReviewItems(visibleReviews, userId),
  };
}

async function renderReviewForm(res, userGame, values, errors) {
  const game = await Game.findById(userGame.game);
  if (!game) {
    throw createError(404, GAME_NOT_FOUND_MESSAGE);
  }
  res.status(400).render("reviews/form", {
    title: "리뷰 저장",
    headerBack: getReviewTabHref(userGame),
    gameTitle: game.title,
    reviewForm: buildReviewForm(userGame, values, errors),
  });
}

async function upsert(req, res) {
  const userGame = req.userGame;
  const body = req.body || {}; // 본문 없이 온 요청은 req.body가 undefined다
  const values = readReviewForm(body);

  const rating = toRating(values.rating);
  if (Number.isNaN(rating)) {
    return renderReviewForm(res, userGame, values, [RATING_NUMBER_MESSAGE]);
  }

  // 이 항목의 리뷰가 있으면 고치고, 없으면 새로 만든다
  let review = await Review.findOne({ user: req.user._id, userGame: userGame._id });
  if (!review) {
    review = new Review({ user: req.user._id, userGame: userGame._id, game: userGame.game });
  }
  review.rating = rating;
  review.body = values.body;
  review.isPublic = values.isPublic;

  try {
    await review.save();
  } catch (err) {
    if (err.name === "ValidationError") {
      return renderReviewForm(res, userGame, values, getValidationMessages(err));
    }
    // 같은 게임 리뷰를 거의 동시에 두 번 만들면 unique 인덱스가 막는다
    if (err.code === 11000) {
      return renderReviewForm(res, userGame, values, [DUPLICATE_REVIEW_MESSAGE]);
    }
    throw err;
  }

  req.session.flash = SAVED_MESSAGE;
  res.redirect(getReviewTabHref(userGame));
}

async function destroy(req, res) {
  const userGame = req.userGame;

  const result = await Review.deleteOne({ user: req.user._id, userGame: userGame._id });

  if (result.deletedCount > 0) {
    req.session.flash = DELETED_MESSAGE;
  }
  res.redirect(getReviewTabHref(userGame));
}

module.exports = {
  buildReviewTab,
  buildMyRating,
  buildMyReviewRows,
  buildPublicReviewSection,
  upsert,
  destroy,
};
