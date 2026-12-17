import { requireAdmin } from "./auth.js";
import { mountAdminNav } from "./nav.js";
import { db } from "../firebase-core.js";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { loadAllSchedules, nextSortOrder } from "./data.js";
import {
  escapeHtml,
  friendlyError,
  combineDateTime,
  formatDateTime,
  toDate,
} from "../common/utils.js";
import { openModal, confirmDialog, showToast, setEmpty } from "../common/ui.js";

const adminReady = requireAdmin();
const schedulesReady = loadAllSchedules();

await adminReady;
mountAdminNav("/admin/schedules/");

const listEl = document.getElementById("scheduleList");
let schedules = [];

function toInputDate(d) {
  const x = toDate(d) || new Date();
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
function toInputTime(d) {
  const x = toDate(d) || new Date();
  return `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`;
}

async function refresh() {
  listEl.innerHTML = `<div class="loading-state">정보를 불러오는 중...</div>`;
  try {
    const loader = refresh._loaded ? loadAllSchedules() : schedulesReady;
    refresh._loaded = true;
    schedules = await loader;
    render();
  } catch (e) {
    listEl.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(e))}</div></div>`;
  }
}

function render() {
  if (!schedules.length) {
    setEmpty(listEl, "등록된 체크인 시간이 없습니다.", "먼저 체크인 시간을 추가해 주세요.",
      `<button type="button" class="btn btn--primary" id="emptyAdd">+ 체크인 시간 추가</button>`);
    listEl.querySelector("#emptyAdd")?.addEventListener("click", () => editSchedule(null));
    return;
  }
  listEl.innerHTML = schedules.map((s) => {
    const open = toDate(s.openAt) || combineDateTime(s.date, s.openTime || s.time);
    const close = toDate(s.closeAt) || combineDateTime(s.date, s.closeTime || s.time);
    return `
      <article class="card" style="margin-bottom:10px">
        <div class="class-block__head">
          <div>
            <h2 style="margin:0;font-size:1.15rem">${escapeHtml(s.name)}</h2>
            <div class="muted">${escapeHtml(s.date || "")} · ${escapeHtml(s.time || "")}</div>
            ${s.description ? `<div style="margin-top:4px">${escapeHtml(s.description)}</div>` : ""}
            <div class="muted" style="font-size:13px">제출 허용 ${escapeHtml(formatDateTime(open))} ~ ${escapeHtml(formatDateTime(close))}</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn" data-edit="${s.id}">수정</button>
            <button type="button" class="btn btn--danger" data-del="${s.id}">삭제</button>
          </div>
        </div>
      </article>`;
  }).join("");
  listEl.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.onclick = () => editSchedule(schedules.find((s) => s.id === btn.dataset.edit));
  });
  listEl.querySelectorAll("[data-del]").forEach((btn) => {
    btn.onclick = () => removeSchedule(btn.dataset.del);
  });
}

async function editSchedule(existing) {
  const today = toInputDate(new Date());
  const data = await openModal({
    title: existing ? "체크인 시간 수정" : "체크인 시간 추가",
    confirmText: "저장",
    bodyHtml: `
      <form>
        <div class="field">
          <label for="name">체크인 이름</label>
          <input id="name" name="name" required maxlength="60" value="${escapeHtml(existing?.name || "")}" placeholder="예: 오후 자유활동" />
        </div>
        <div class="field">
          <label for="date">날짜</label>
          <input id="date" name="date" type="date" required value="${escapeHtml(existing?.date || today)}" />
        </div>
        <div class="field">
          <label for="time">시간</label>
          <input id="time" name="time" type="time" required value="${escapeHtml(existing?.time || "16:00")}" />
        </div>
        <div class="field">
          <label for="description">설명</label>
          <input id="description" name="description" maxlength="80" value="${escapeHtml(existing?.description || "")}" placeholder="예: 독립기념관 출발 전" />
        </div>
        <div class="field">
          <label for="openTime">제출 허용 시작시간</label>
          <input id="openTime" name="openTime" type="time" required value="${escapeHtml(existing?.openTime || existing?.time || "15:50")}" />
        </div>
        <div class="field">
          <label for="closeTime">제출 마감시간</label>
          <input id="closeTime" name="closeTime" type="time" required value="${escapeHtml(existing?.closeTime || existing?.time || "16:10")}" />
        </div>
      </form>`,
  });
  if (!data) return;

  const openAt = combineDateTime(data.date, data.openTime);
  const closeAt = combineDateTime(data.date, data.closeTime);
  const at = combineDateTime(data.date, data.time);
  if (!openAt || !closeAt || !at || closeAt <= openAt) {
    showToast("마감 시간은 시작 시간보다 늦어야 합니다.", "error");
    return;
  }

  const payload = {
    name: data.name.trim(),
    date: data.date,
    time: data.time,
    description: String(data.description || "").trim(),
    openTime: data.openTime,
    closeTime: data.closeTime,
    openAt: Timestamp.fromDate(openAt),
    closeAt: Timestamp.fromDate(closeAt),
    at: Timestamp.fromDate(at),
    isActive: true,
    updatedAt: serverTimestamp(),
  };

  if (existing) {
    await updateDoc(doc(db, "checkinSchedules", existing.id), payload);
    showToast("일정을 수정했습니다.", "ok");
  } else {
    const id = doc(collection(db, "checkinSchedules")).id;
    await setDoc(doc(db, "checkinSchedules", id), {
      ...payload,
      sortOrder: await nextSortOrder(schedules),
      createdAt: serverTimestamp(),
    });
    showToast("일정을 추가했습니다.", "ok");
  }
  refresh();
}

async function removeSchedule(id) {
  if (!(await confirmDialog("이 체크인 시간을 삭제할까요? (이미 제출된 기록은 남습니다)", {
    title: "일정 삭제", danger: true, confirmText: "삭제",
  }))) return;
  await deleteDoc(doc(db, "checkinSchedules", id));
  showToast("삭제했습니다.", "ok");
  refresh();
}

document.getElementById("btnAddSchedule").addEventListener("click", () => editSchedule(null));
refresh();
