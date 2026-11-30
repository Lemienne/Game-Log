// 홈 화면에 자동 동기화 표시가 있으면 Steam 동기화를 요청하고 끝나면 결과 안내를 띄운다
const autoSyncMessage = document.querySelector("[data-auto-sync]");

const SYNCING_TEXT = "Steam 라이브러리를 동기화하는 중입니다.";
const FAILED_TEXT = "자동 동기화에 실패했습니다. 계정 화면에서 다시 시도해 주세요.";

async function runAutoSync() {
  autoSyncMessage.textContent = SYNCING_TEXT;
  autoSyncMessage.hidden = false;

  try {
    const response = await fetch("/steam/sync", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    const result = await response.json();
    autoSyncMessage.textContent = result.message || FAILED_TEXT;
  } catch (error) {
    autoSyncMessage.textContent = FAILED_TEXT;
  }
}

if (autoSyncMessage) {
  runAutoSync();
}
