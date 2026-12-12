// 목표의 완료 버튼을 누르면 페이지를 다시 불러오지 않고 완료 상태를 바꾼다
const goalMessage = document.querySelector("[data-goal-message]");
const toggleForms = document.querySelectorAll("[data-goal-toggle]");

const GOAL_TOGGLE_FAILED_TEXT = "목표 상태를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.";

// 서버가 돌려준 완료 상태를 숨은 값, 버튼, 체크 표시, 상태 글자, 안내 문구에 반영한다
function showDoneState(form, button, isDone) {
  let buttonText = "완료 표시";
  let statusText = "진행 중";
  let messageText = "목표의 완료를 취소했습니다.";
  if (isDone) {
    buttonText = "완료 취소";
    statusText = "완료";
    messageText = "목표를 완료로 표시했습니다.";
  }

  // 다음에 누르면 반대 상태를 보내도록 숨은 값을 바꾼다
  form.elements.isDone.value = String(!isDone);
  // 버튼은 동그라미 모양이라 글자 대신 aria-label로 동작을 알려 준다
  button.setAttribute("aria-label", buttonText);
  const goalItem = form.closest("li");
  goalItem.classList.toggle("goal-check-done", isDone);
  const goalStatus = goalItem.querySelector("[data-goal-status]");
  goalStatus.textContent = statusText;
  goalMessage.textContent = messageText;
}

// 완료 상태를 fetch로 보내고 응답에 맞춰 화면을 바꾼다
async function toggleGoal(form) {
  const button = form.querySelector("button");
  // 응답을 기다리는 동안 다시 누른 것은 무시한다
  if (button.disabled) {
    return;
  }
  button.disabled = true;
  goalMessage.textContent = "";

  try {
    const nextIsDone = form.elements.isDone.value === "true";
    const response = await fetch(form.dataset.goalUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ isDone: nextIsDone }),
    });
    if (!response.ok) {
      throw new Error("목표 상태를 저장하지 못했습니다.");
    }
    const result = await response.json();
    if (typeof result.isDone !== "boolean") {
      throw new Error("목표 상태를 확인하지 못했습니다.");
    }
    showDoneState(form, button, result.isDone);
  } catch (error) {
    goalMessage.textContent = GOAL_TOGGLE_FAILED_TEXT;
  } finally {
    button.disabled = false;
  }
}

for (const form of toggleForms) {
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    toggleGoal(form);
  });
}
