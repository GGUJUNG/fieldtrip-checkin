import { requireAdmin } from "./auth.js";
import { mountAdminNav } from "./nav.js";
import { db } from "../firebase-core.js";
import {
  collection,
  onSnapshot,
  deleteDoc,
  doc,
  getDocs,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  loadAllClasses,
  loadAllGroups,
  loadAllSchedules,
} from "./data.js";
import { checkinHasPhoto, deleteCheckinPhoto, resolveCheckinPhotoUrl } from "../common/storage-photos.js";
import {
  escapeHtml,
  statusMeta,
  formatKoreanDateTime,
  toDate,
  friendlyError,
} from "../common/utils.js";
import { openModal, confirmDialog, showToast, openPhotoViewer } from "../common/ui.js";
import { bindDownloadAllPhotosButton } from "./download-photos.js";

const adminReady = requireAdmin();
const rosterReady = Promise.all([
  loadAllClasses(),
  loadAllGroups(),
  loadAllSchedules(),
]);

await adminReady;
mountAdminNav("/admin/history/");

const listEl = document.getElementById("historyList");
const fDate = document.getElementById("fDate");
const fClass = document.getElementById("fClass");
const fGroup = document.getElementById("fGroup");
const fSchedule = document.getElementById("fSchedule");
const fStatus = document.getElementById("fStatus");

let classes = [];
let groups = [];
let schedules = [];
let checkins = [];

async function boot() {
  [classes, groups, schedules] = await rosterReady;
  fClass.innerHTML = `<option value="">전체</option>` + classes.map((c) =>
    `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  fSchedule.innerHTML = `<option value="">전체</option>` + schedules.map((s) =>
    `<option value="${s.id}">${escapeHtml(s.date || "")} ${escapeHtml(s.time || "")} ${escapeHtml(s.name || "")}</option>`).join("");
  refreshGroups();
  [fDate, fClass, fGroup, fSchedule, fStatus].forEach((el) => el.addEventListener("change", render));
  fClass.addEventListener("change", () => { refreshGroups(); render(); });

  onSnapshot(collection(db, "checkins"), (snap) => {
    checkins = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    render();
  }, (err) => {
    listEl.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(err))}</div></div>`;
  });
}

function refreshGroups() {
  const classId = fClass.value;
  const list = classId ? groups.filter((g) => g.classId === classId) : groups;
  fGroup.innerHTML = `<option value="">전체</option>` + list.map((g) => {
    const c = classes.find((x) => x.id === g.classId);
    return `<option value="${g.id}">${escapeHtml(c?.name || "")} ${escapeHtml(g.name)}</option>`;
  }).join("");
}

function filtered() {
  return checkins
    .filter((c) => {
      if (fClass.value && c.classId !== fClass.value) return false;
      if (fGroup.value && c.groupId !== fGroup.value) return false;
      if (fSchedule.value && c.scheduleId !== fSchedule.value) return false;
      if (fStatus.value && c.status !== fStatus.value) return false;
      if (fDate.value) {
        const d = toDate(c.submittedAt);
        if (!d) return false;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        if (key !== fDate.value) return false;
      }
      return true;
    })
    .sort((a, b) => (toDate(b.submittedAt)?.getTime() || 0) - (toDate(a.submittedAt)?.getTime() || 0));
}

function render() {
  const rows = filtered();
  if (!rows.length) {
    listEl.innerHTML = `<div class="empty-state"><div class="empty-state__title">조건에 맞는 기록이 없습니다.</div></div>`;
    return;
  }
  listEl.innerHTML = rows.map((c) => {
    const m = statusMeta(c.status);
    return `
      <div class="history-item" data-id="${c.id}">
        <div>
          <div style="font-weight:800">${escapeHtml(formatKoreanDateTime(toDate(c.submittedAt)))}</div>
          <div>${escapeHtml(c.className)} ${escapeHtml(c.groupName)}</div>
          <div class="status-pill status-pill--${m.tone}" style="margin-top:4px">${escapeHtml(m.short)}</div>
          <div class="muted" style="font-size:13px">${escapeHtml(c.scheduleName || "")}</div>
        </div>
        <div style="display:grid;gap:6px;justify-items:end">
          ${checkinHasPhoto(c) ? `<button type="button" class="btn" data-photo-id="${c.id}">사진</button>` : ""}
          <button type="button" class="btn btn--danger" data-del="${c.id}">삭제</button>
        </div>
      </div>`;
  }).join("");

  listEl.querySelectorAll("[data-photo-id]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const c = checkins.find((x) => x.id === btn.dataset.photoId);
      if (!c || !checkinHasPhoto(c)) return;
      openPhotoViewer({
        title: "체크인 사진",
        meta: [
          `${c.className || ""} · ${c.groupName || ""}`,
          c.scheduleName ? `${c.scheduleName}` : "",
          `제출 ${formatKoreanDateTime(toDate(c.submittedAt))}`,
        ].filter(Boolean),
        loadUrl: () => resolveCheckinPhotoUrl(c),
        alt: "체크인 사진",
      });
    };
  });
  listEl.querySelectorAll("[data-del]").forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      if (!(await confirmDialog("이 체크인 기록을 삭제할까요?", { danger: true, confirmText: "삭제" }))) return;
      await deleteCheckin(btn.dataset.del);
    };
  });
  listEl.querySelectorAll(".history-item").forEach((row) => {
    row.addEventListener("click", () => showDetail(row.dataset.id));
  });
}

function showDetail(id) {
  const c = checkins.find((x) => x.id === id);
  if (!c) return;
  const m = statusMeta(c.status);
  const present = (c.presentStudents || []).map((s) => s.name).join(", ") || "-";
  const absent = (c.absentStudents || []).map((s) => s.name).join(", ") || "없음";
  openModal({
    title: "체크인 상세",
    confirmText: "닫기",
    cancelText: "",
    bodyHtml: `
      <div class="status-pill status-pill--${m.tone}">${escapeHtml(m.label)}</div>
      <p><strong>${escapeHtml(c.className)} · ${escapeHtml(c.groupName)}</strong></p>
      <p>${escapeHtml(c.scheduleName || "")}</p>
      <p>제출: ${escapeHtml(formatKoreanDateTime(toDate(c.submittedAt)))}</p>
      <p>함께 있던 학생: ${escapeHtml(present)}</p>
      <p>빠진 학생: ${escapeHtml(absent)}</p>
      <p>전달사항: ${escapeHtml(c.note || "(없음)")}</p>
      ${checkinHasPhoto(c) ? `<p><button type="button" class="btn btn--table" id="historyPhotoBtn">사진 보기</button></p>` : ""}
    `,
  });
  const photoBtn = document.querySelector("#historyPhotoBtn");
  if (photoBtn) {
    photoBtn.onclick = () => {
      openPhotoViewer({
        title: "체크인 사진",
        meta: [
          `${c.className || ""} · ${c.groupName || ""}`,
          c.scheduleName || "",
          `제출 ${formatKoreanDateTime(toDate(c.submittedAt))}`,
        ].filter(Boolean),
        loadUrl: () => resolveCheckinPhotoUrl(c),
        alt: "체크인 사진",
      });
    };
  }
}

async function deleteCheckin(id) {
  const c = checkins.find((x) => x.id === id) || { id };
  // Delete Storage first while admin session is active, then Firestore
  await deleteCheckinPhoto(c);
  await deleteDoc(doc(db, "checkins", id));
  showToast("기록을 삭제했습니다.", "ok");
}

document.getElementById("btnWipeAll").addEventListener("click", async () => {
  const data = await openModal({
    title: "체크인 기록 전체 삭제",
    confirmText: "전체 삭제",
    danger: true,
    bodyHtml: `
      <p class="modal-msg">정말 모든 체크인 기록과 사진을 삭제하시겠습니까?

삭제한 데이터는 복구할 수 없습니다.

반/조/학생 명단은 유지됩니다.

삭제하려면 아래에 DELETE 를 입력하세요.</p>
      <form>
        <div class="field">
          <label for="confirm">확인 문구</label>
          <input id="confirm" name="confirm" required placeholder="DELETE" autocomplete="off" />
        </div>
      </form>`,
  });
  if (!data) return;
  if (String(data.confirm || "").trim() !== "DELETE") {
    showToast("DELETE 를 정확히 입력해야 합니다.", "error");
    return;
  }
  const snap = await getDocs(collection(db, "checkins"));
  let photoFail = 0;
  for (const d of snap.docs) {
    const row = { id: d.id, ...d.data() };
    const ok = await deleteCheckinPhoto(row);
    if (row.photoUrl && !ok) photoFail++;
    await deleteDoc(d.ref);
  }
  showToast(
    photoFail
      ? `기록을 삭제했습니다. (사진 ${photoFail}개는 콘솔에서 확인)`
      : "모든 체크인 기록과 사진을 삭제했습니다.",
    "ok"
  );
});

bindDownloadAllPhotosButton(document.getElementById("btnDownloadPhotos"));
boot();
