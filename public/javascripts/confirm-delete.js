// data-confirm 속성이 있는 폼은 보내기 전에 그 문구로 확인 창을 띄운다
const confirmForms = document.querySelectorAll("form[data-confirm]");

for (const form of confirmForms) {
  form.addEventListener("submit", function (event) {
    const message = form.dataset.confirm;
    if (!window.confirm(message)) {
      event.preventDefault();
    }
  });
}
