const goalMessage = document.querySelector("[data-goal-message]");

for (const form of document.querySelectorAll("[data-goal-toggle]")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    if (button.disabled) {
      return;
    }
    const state = form.elements.isDone;
    button.disabled = true;
    goalMessage.textContent = "";

    try {
      const response = await fetch(form.dataset.goalUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ isDone: state.value === "true" }),
      });
      if (!response.ok) {
        throw new Error("목표 상태를 저장하지 못했습니다.");
      }
      const { isDone } = await response.json();
      if (typeof isDone !== "boolean") {
        throw new Error("목표 상태를 확인하지 못했습니다.");
      }
      state.value = String(!isDone);
      button.textContent = isDone ? "완료 취소" : "완료 표시";
      form.closest("li").querySelector("[data-goal-status]").textContent = isDone ? "완료" : "진행 중";
      goalMessage.textContent = isDone ? "목표를 완료로 표시했습니다." : "목표의 완료를 취소했습니다.";
    } catch {
      goalMessage.textContent = "목표 상태를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.";
    } finally {
      button.disabled = false;
    }
  });
}
