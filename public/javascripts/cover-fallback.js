// 불러오지 못한 게임 커버만 같은 크기의 "커버 없음" 칸으로 바꾼다
const COVER_IMAGE_SELECTOR = "img[data-cover-fallback]";
const COVER_PLACEHOLDER_TEXT = "커버 없음";

function showCoverPlaceholder(image) {
  const placeholder = document.createElement("span");
  placeholder.className = image.className;
  placeholder.classList.remove("library-cover", "game-detail-cover");
  placeholder.classList.add("poster-placeholder");
  placeholder.setAttribute("aria-hidden", "true");
  placeholder.textContent = COVER_PLACEHOLDER_TEXT;
  image.replaceWith(placeholder);
}

// 이미지의 error 이벤트는 버블링하지 않으므로 캡처 단계에서 받는다
document.addEventListener("error", function (event) {
  const target = event.target;
  if (target.tagName === "IMG" && target.matches(COVER_IMAGE_SELECTOR)) {
    showCoverPlaceholder(target);
  }
}, true);

// 스크립트가 실행되기 전에 이미 실패한 이미지도 바꾼다
const coverImages = document.querySelectorAll(COVER_IMAGE_SELECTOR);
for (const image of coverImages) {
  if (image.complete && image.naturalWidth === 0) {
    showCoverPlaceholder(image);
  }
}
