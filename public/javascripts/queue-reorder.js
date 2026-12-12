// 리스트업의 "나의 플레이 순서"에서 손잡이를 끌어 순서를 바꾸고 서버에 저장한다
const orderList = document.querySelector("[data-queue-order]");
const orderMessage = document.querySelector("[data-queue-message]");
const cardList = document.querySelector("[data-queue-cards]");

const ORDER_SAVE_FAILED_TEXT = "순서를 저장하지 못했습니다. 저장된 순서로 다시 불러옵니다.";
const ORDER_NUMBER_LENGTH = 2;
const RELOAD_DELAY_MS = 1500;
// 화면 위아래 끝에서 이 거리 안으로 끌면 화면을 조금씩 굴린다
const AUTO_SCROLL_EDGE = 128;
const AUTO_SCROLL_STEP = 12;

// 끄는 중인 항목, 포인터 번호, 끌기 전 순서. 끌지 않을 때는 null
let dragging = null;
let isSaving = false;

function getItems() {
  return Array.from(orderList.querySelectorAll("[data-queue-item]"));
}

function getOrderIds() {
  const ids = [];
  for (const item of getItems()) {
    ids.push(item.dataset.queueItem);
  }
  return ids;
}

function isSameOrder(firstIds, secondIds) {
  return firstIds.join(",") === secondIds.join(",");
}

// 지금 놓인 자리대로 번호를 01, 02…로 다시 쓴다
function renumberItems() {
  const items = getItems();
  for (let position = 0; position < items.length; position++) {
    const number = items[position].querySelector("[data-queue-number]");
    number.textContent = String(position + 1).padStart(ORDER_NUMBER_LENGTH, "0");
  }
}

// 순서 목록의 항목을 ids 순서대로 다시 붙인다
function arrangeItems(ids) {
  for (const id of ids) {
    const item = orderList.querySelector('[data-queue-item="' + id + '"]');
    orderList.append(item);
  }
  renumberItems();
}

// 위쪽 커버 카드도 ids 순서대로 다시 붙인다
function arrangeCards(ids) {
  for (const id of ids) {
    const card = cardList.querySelector('[data-queue-card="' + id + '"]');
    cardList.append(card);
  }
}

// 항목을 대상 자리로 옮긴다. 항목을 떼어 내면 포인터 잡기가 풀리므로 사이에 있는 항목들을 반대편으로 옮긴다
function moveItemTo(item, target) {
  const items = getItems();
  const itemPosition = items.indexOf(item);
  const targetPosition = items.indexOf(target);
  if (itemPosition < targetPosition) {
    for (let position = itemPosition + 1; position <= targetPosition; position++) {
      item.before(items[position]);
    }
  } else {
    for (let position = itemPosition - 1; position >= targetPosition; position--) {
      item.after(items[position]);
    }
  }
  renumberItems();
}

// 포인터 아래에 있는, 끄는 항목이 아닌 다른 항목을 찾는다
function findItemAt(x, y) {
  const element = document.elementFromPoint(x, y);
  if (!element) {
    return null;
  }
  const item = element.closest("[data-queue-item]");
  if (!item || item === dragging.item || !orderList.contains(item)) {
    return null;
  }
  return item;
}

// 손가락이 화면 끝에 가까우면 목록이 보이도록 화면을 굴린다
function scrollNearEdge(y) {
  if (y < AUTO_SCROLL_EDGE) {
    window.scrollBy(0, -AUTO_SCROLL_STEP);
  } else if (y > window.innerHeight - AUTO_SCROLL_EDGE) {
    window.scrollBy(0, AUTO_SCROLL_STEP);
  }
}

function showSaveFailed() {
  orderMessage.textContent = ORDER_SAVE_FAILED_TEXT;
  setTimeout(function () {
    location.reload();
  }, RELOAD_DELAY_MS);
}

// 바뀐 순서를 fetch로 저장한다. 실패하면 안내 뒤 화면을 다시 불러와 서버 순서로 되돌린다
async function saveOrder(ids) {
  isSaving = true;
  orderMessage.textContent = "";
  try {
    const response = await fetch(orderList.dataset.queueOrderUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) {
      throw new Error("순서를 저장하지 못했습니다.");
    }
    arrangeCards(ids);
  } catch (error) {
    showSaveFailed();
  } finally {
    isSaving = false;
  }
}

// 순서가 바뀌었을 때만 저장한다
function saveIfChanged(startIds) {
  const ids = getOrderIds();
  if (!isSameOrder(startIds, ids)) {
    saveOrder(ids);
  }
}

function startDrag(event) {
  const handle = event.currentTarget;
  // 저장하는 동안이나 이미 끄는 중이면 새로 시작하지 않는다
  if (isSaving || dragging || (event.pointerType === "mouse" && event.button !== 0)) {
    return;
  }
  event.preventDefault();
  handle.setPointerCapture(event.pointerId);

  const item = handle.closest("[data-queue-item]");
  item.classList.add("is-moving");
  orderList.classList.add("is-reordering");
  dragging = { item, pointerId: event.pointerId, startIds: getOrderIds() };
}

function moveDrag(event) {
  if (!dragging || dragging.pointerId !== event.pointerId) {
    return;
  }
  scrollNearEdge(event.clientY);
  const target = findItemAt(event.clientX, event.clientY);
  if (target) {
    moveItemTo(dragging.item, target);
  }
}

// 끌기를 끝내고 끌기 전 순서를 돌려준다
function finishDrag() {
  const startIds = dragging.startIds;
  dragging.item.classList.remove("is-moving");
  orderList.classList.remove("is-reordering");
  dragging = null;
  return startIds;
}

function endDrag(event) {
  if (!dragging || dragging.pointerId !== event.pointerId) {
    return;
  }
  const startIds = finishDrag();
  saveIfChanged(startIds);
}

// 브라우저가 끌기를 가로채면 끌기 전 순서로 되돌린다
function cancelDrag(event) {
  if (!dragging || dragging.pointerId !== event.pointerId) {
    return;
  }
  const startIds = finishDrag();
  arrangeItems(startIds);
}

// 키보드로는 손잡이에서 위·아래 화살표로 한 칸씩 옮긴다
function moveByKey(event) {
  if (isSaving || dragging) {
    return;
  }
  const handle = event.currentTarget;
  const item = handle.closest("[data-queue-item]");
  let target = null;
  if (event.key === "ArrowUp") {
    target = item.previousElementSibling;
  } else if (event.key === "ArrowDown") {
    target = item.nextElementSibling;
  } else {
    return;
  }
  event.preventDefault();
  if (!target) {
    return;
  }
  const startIds = getOrderIds();
  moveItemTo(item, target);
  saveIfChanged(startIds);
}

for (const handle of orderList.querySelectorAll("[data-queue-handle]")) {
  handle.addEventListener("pointerdown", startDrag);
  handle.addEventListener("pointermove", moveDrag);
  handle.addEventListener("pointerup", endDrag);
  handle.addEventListener("pointercancel", cancelDrag);
  handle.addEventListener("keydown", moveByKey);
}
