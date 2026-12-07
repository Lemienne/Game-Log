// 실패한 게임 커버만 같은 크기의 빈 포스터로 대체한다
(function () {
  const selector = "img[data-cover-fallback]";

  function showPlaceholder(image) {
    const placeholder = document.createElement("span");
    placeholder.className = image.className;
    placeholder.classList.remove("library-cover", "game-detail-cover");
    placeholder.classList.add("poster-placeholder");
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.textContent = "커버 없음";
    image.replaceWith(placeholder);
  }

  // 지연 로딩 이미지의 error는 버블링하지 않으므로 캡처 단계에서 받는다
  document.addEventListener("error", (event) => {
    if (event.target.matches?.(selector)) {
      showPlaceholder(event.target);
    }
  }, true);

  // 스크립트가 실행되기 전에 실패한 이미지도 처리한다
  document.querySelectorAll(selector).forEach((image) => {
    if (image.complete && image.naturalWidth === 0) {
      showPlaceholder(image);
    }
  });
}());
