import { requireAdmin } from "./auth.js";
import { mountAdminNav } from "./nav.js";
import { db } from "../firebase-core.js";
import {
  collection,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  loadAllClasses,
  loadAllGroups,
  loadAllStudents,
  loadAllSchedules,
} from "./data.js";
import { checkinHasPhoto, prefetchPhotoUrl, resolveCheckinPhotoUrl } from "../common/storage-photos.js";
import {
  escapeHtml,
  statusMeta,
  formatTime,
  toDate,
  friendlyError,
  sortByOrder,
  normalizeSchedule,
} from "../common/utils.js";
import { openPhotoViewer, showToast } from "../common/ui.js";
import { bindDownloadAllPhotosButton } from "./download-photos.js";

const adminReady = requireAdmin();
const rosterReady = Promise.all([
  loadAllClasses(),
  loadAllGroups(),
  loadAllStudents(),
  loadAllSchedules(),
]);

await adminReady;
mountAdminNav("/admin/dashboard/");

const board = document.getElementById("board");
const summaryEl = document.getElementById("summary");
const classFilters = document.getElementById("classFilters");
const scheduleLabel = document.getElementById("activeScheduleLabel");
const scheduleSelectWrap = document.getElementById("scheduleSelectWrap");

let classes = [];
let groups = [];
let students = [];
let schedules = [];
let checkins = new Map();
let selectedClassId = "";
let selectedScheduleId = "";
let statusFilter = "";
let unsubCheckins = null;

function currentSchedule() {
  return schedules.find((s) => s.id === selectedScheduleId) || null;
}

function pickDefaultSchedule(list) {
  const now = new Date();
  const open = list.filter((s) => s.openAt && s.closeAt && now >= s.openAt && now <= s.closeAt);
  if (open.length) return open[open.length - 1];
  const upcoming = list.filter((s) => s.at && s.at > now);
  if (upcoming.length) return upcoming[0];
  return list[list.length - 1] || null;
}

function studentsOf(groupId) {
  return students.filter((s) => s.groupId === groupId).sort(sortByOrder);
}

function namesOf(groupId) {
  return studentsOf(groupId).map((s) => s.name).join(" · ");
}

async function init() {
  try {
    const [c, g, s, sch] = await rosterReady;
    classes = c;
    groups = g;
    students = s;
    schedules = sch.map(normalizeSchedule);
    const def = pickDefaultSchedule(schedules);
    selectedScheduleId = def?.id || "";
    renderFilters();
    renderScheduleSelect();
    listenCheckins();
    render();
  } catch (e) {
    board.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(e))}</div></div>`;
  }
}

function renderFilters() {
  classFilters.innerHTML = `
    <button type="button" class="chip ${!selectedClassId ? "is-active" : ""}" data-class="">전체</button>
    ${classes.map((c) => `
      <button type="button" class="chip ${selectedClassId === c.id ? "is-active" : ""}" data-class="${c.id}">${escapeHtml(c.name)}</button>
    `).join("")}`;
  classFilters.querySelectorAll("[data-class]").forEach((btn) => {
    btn.onclick = () => {
      selectedClassId = btn.dataset.class || "";
      renderFilters();
      render();
    };
  });
}

function renderScheduleSelect() {
  scheduleSelectWrap.innerHTML = `
    <label for="schedSel">체크인 일정</label>
    <select id="schedSel">
      ${schedules.map((s) => `
        <option value="${s.id}" ${s.id === selectedScheduleId ? "selected" : ""}>
          ${escapeHtml(s.time || "")} · ${escapeHtml(s.name || "")}
        </option>`).join("")}
    </select>`;
  const sel = scheduleSelectWrap.querySelector("#schedSel");
  if (sel) {
    sel.onchange = () => {
      selectedScheduleId = sel.value;
      render();
    };
  }
}

function listenCheckins() {
  if (unsubCheckins) unsubCheckins();
  unsubCheckins = onSnapshot(
    collection(db, "checkins"),
    (snap) => {
      checkins = new Map();
      snap.docs.forEach((d) => checkins.set(d.id, { id: d.id, ...d.data() }));
      render();
    },
    (err) => {
      showToast(friendlyError(err), "error");
    }
  );
}

function rowsForBoard() {
  const sched = currentSchedule();
  let list = groups.slice().sort(sortByOrder);
  if (selectedClassId) list = list.filter((g) => g.classId === selectedClassId);
  return list.map((g) => {
    const cls = classes.find((c) => c.id === g.classId);
    const checkin = sched ? checkins.get(`${sched.id}_${g.id}`) : null;
    return { group: g, class: cls, checkin, schedule: sched };
  });
}

function applyStatusFilter(rows) {
  if (!statusFilter) return rows;
  return rows.filter((r) => {
    if (statusFilter === "missing") return !r.checkin;
    if (statusFilter === "submitted") return !!r.checkin;
    if (statusFilter === "caution") return r.checkin?.status === "caution";
    if (statusFilter === "help") return r.checkin?.status === "help";
    return true;
  });
}

function renderSummary(rows) {
  const total = rows.length;
  const submitted = rows.filter((r) => r.checkin).length;
  const missing = total - submitted;
  const caution = rows.filter((r) => r.checkin?.status === "caution").length;
  const help = rows.filter((r) => r.checkin?.status === "help").length;
  const sched = currentSchedule();
  scheduleLabel.textContent = sched
    ? `${sched.name || ""} · ${sched.time || formatTime(sched.at)}`
    : "등록된 체크인 시간이 없습니다.";

  const items = [
    { key: "", label: "전체 조", num: total },
    { key: "submitted", label: "제출완료", num: submitted },
    { key: "missing", label: "미제출", num: missing },
    { key: "caution", label: "주의", num: caution },
    { key: "help", label: "도움요청", num: help },
  ];
  summaryEl.innerHTML = items.map((it) => `
    <button type="button" class="summary-card ${statusFilter === it.key ? "is-active" : ""}" data-filter="${it.key}">
      <div class="num">${it.num}</div>
      <div class="lbl">${it.label}</div>
    </button>`).join("");
  summaryEl.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.onclick = () => {
      statusFilter = btn.dataset.filter || "";
      render();
    };
  });
}

function renderGlance(rows) {
  return "";
}

function statusLabel(checkin) {
  if (!checkin) return { text: "미제출", tone: "muted" };
  const m = statusMeta(checkin.status);
  return { text: m.short, tone: m.tone };
}

function renderTableRow({ group, class: cls, checkin }) {
  const names = namesOf(group.id);
  const sched = currentSchedule();
  const time = sched ? escapeHtml(sched.time || formatTime(sched.at) || "") : "-";
  const st = statusLabel(checkin);
  const when = checkin ? formatTime(toDate(checkin.submittedAt) || new Date()) : "-";
  const present = checkin ? (checkin.presentStudents || []).length : 0;
  const absent = checkin ? (checkin.absentStudents || []).length : 0;
  const total = present + absent;
  const count = total ? `${present}/${total}` : "-";
  const help = checkin?.status === "help";
  const hasPhoto = checkinHasPhoto(checkin);

  return `
    <tr class="${help ? "admin-row--help" : ""}">
      <td class="col-class" data-label="반">${escapeHtml(cls?.name || "")}</td>
      <td class="col-group" data-label="조"><strong>${escapeHtml(group.name)}</strong></td>
      <td class="col-time" data-label="시간">${time}</td>
      <td class="col-status" data-label="상태">
        <span class="status-text">
          <span class="status-dot status-dot--${st.tone}"></span>${escapeHtml(st.text)}
        </span>
      </td>
      <td class="col-count" data-label="인원"><span class="cell-value">${escapeHtml(count)}</span></td>
      <td class="col-submitted" data-label="제출"><span class="cell-value">${escapeHtml(when)}</span></td>
      <td class="col-actions actions" data-label="">
        <div class="row-actions">
          ${hasPhoto ? `<button type="button" class="btn btn--table" data-photo-id="${escapeHtml(checkin.id)}">사진</button>` : ""}
          <button type="button" class="btn btn--table" data-detail="${group.id}">상세</button>
        </div>
      </td>
    </tr>`;
}

function renderCard() {
  return "";
}

function render() {
  const allRows = rowsForBoard();
  renderSummary(allRows);
  const rows = applyStatusFilter(allRows);

  if (!schedules.length) {
    board.innerHTML = `<div class="empty-state"><div class="empty-state__title">체크인 시간이 없습니다.</div><a class="btn btn--primary" href="/admin/schedules/">시간 등록하기</a></div>`;
    return;
  }
  if (!groups.length) {
    board.innerHTML = `<div class="empty-state"><div class="empty-state__title">등록된 조가 없습니다.</div><a class="btn btn--primary" href="/admin/classes/">반·조 관리</a></div>`;
    return;
  }
  if (!rows.length) {
    board.innerHTML = `<div class="empty-state"><div class="empty-state__title">조건에 맞는 조가 없습니다.</div></div>`;
    return;
  }

  const byClass = [];
  const classOrder = selectedClassId
    ? classes.filter((c) => c.id === selectedClassId)
    : classes;
  classOrder.forEach((cls) => {
    const list = rows.filter((r) => r.group.classId === cls.id);
    if (list.length) byClass.push({ cls, list });
  });
  const orphans = rows.filter((r) => !classes.some((c) => c.id === r.group.classId));
  if (orphans.length) byClass.push({ cls: { id: "", name: "기타" }, list: orphans });

  board.innerHTML = byClass.map(({ cls, list }) => `
    <section class="class-section">
      <h2 class="class-section__title">${escapeHtml(cls.name)}</h2>
      <div class="admin-table-wrap admin-table-wrap--checkin">
        <table class="admin-table admin-table--checkin">
          <thead>
            <tr>
              <th>반</th>
              <th>조</th>
              <th>시간</th>
              <th>상태</th>
              <th>인원</th>
              <th>제출</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${list.map(renderTableRow).join("")}
          </tbody>
        </table>
      </div>
    </section>`).join("");

  board.querySelectorAll("[data-photo-id]").forEach((btn) => {
    const checkin = checkins.get(btn.dataset.photoId);
    if (checkin) {
      btn.addEventListener("pointerenter", () => prefetchPhotoUrl(checkin), { passive: true });
    }
    btn.onclick = () => openPhoto(btn.dataset.photoId);
  });
  board.querySelectorAll("[data-detail]").forEach((btn) => {
    btn.onclick = () => openGroupDetail(btn.dataset.detail);
  });
}

async function openPhoto(checkinId) {
  const checkin = checkins.get(checkinId);
  if (!checkin || !checkinHasPhoto(checkin)) return;
  const group = groups.find((g) => g.id === checkin.groupId);
  const cls = classes.find((c) => c.id === checkin.classId || c.id === group?.classId);
  const sched = schedules.find((s) => s.id === checkin.scheduleId) || currentSchedule();
  const scheduleTime = sched?.time || formatTime(sched?.at) || "";
  const submitted = formatTime(toDate(checkin.submittedAt) || new Date());

  openPhotoViewer({
    title: "체크인 사진",
    meta: [
      `${cls?.name || checkin.className || ""} · ${group?.name || checkin.groupName || ""}`,
      scheduleTime ? `${scheduleTime} 체크인` : "",
      `제출 ${submitted}`,
    ].filter(Boolean),
    loadUrl: () => resolveCheckinPhotoUrl(checkin),
    alt: "체크인 사진",
  });
}

function openGroupDetail(groupId) {
  const group = groups.find((g) => g.id === groupId);
  const cls = classes.find((c) => c.id === group?.classId);
  const studentNames = namesOf(groupId);
  const history = schedules.map((s) => ({
    schedule: s,
    checkin: checkins.get(`${s.id}_${groupId}`),
  }));

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal" style="width:min(560px,100%);max-height:90vh;overflow:auto">
      <div class="modal__head">${escapeHtml(cls?.name || "")} · ${escapeHtml(group?.name || "")}</div>
      <div class="modal__body">
        <dl class="detail-facts detail-facts--compact">
          <div class="detail-facts__row">
            <dt>학생</dt>
            <dd>${studentNames ? escapeHtml(studentNames) : "명단 없음"}</dd>
          </div>
        </dl>
        <strong>체크인 기록</strong>
        <div class="detail-history">
          ${history.map(({ schedule: s, checkin: c }) => {
            if (!c) {
              return `<div class="detail-history__item detail-history__item--muted">
                ${escapeHtml(s.time || "")} · ${escapeHtml(s.name || "")} — 미제출
              </div>`;
            }
            const m = statusMeta(c.status);
            return `<button type="button" class="btn btn--block detail-history__btn" data-cid="${c.id}">
              <span>${escapeHtml(s.time || "")} · ${escapeHtml(s.name || "")}</span>
              <span class="status-text"><span class="status-dot status-dot--${m.tone}"></span>${escapeHtml(m.short)}</span>
            </button>`;
          }).join("")}
        </div>
        <div id="detailPane" style="margin-top:14px"></div>
      </div>
      <div class="modal__foot"><button type="button" class="btn btn--primary" data-close>닫기</button></div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector("[data-close]").onclick = () => overlay.remove();
  overlay.addEventListener("click", (e) => { if (e.target === overlay) overlay.remove(); });
  overlay.querySelectorAll("[data-cid]").forEach((btn) => {
    btn.onclick = () => showCheckinDetail(overlay, btn.dataset.cid);
  });
}

async function showCheckinDetail(overlay, cid) {
  const c = checkins.get(cid);
  if (!c) return;
  const m = statusMeta(c.status);
  const present = (c.presentStudents || []).map((s) => s.name).join(", ") || "-";
  const absent = (c.absentStudents || []).map((s) => s.name).join(", ") || "없음";
  const hasPhoto = checkinHasPhoto(c);
  const group = groups.find((g) => g.id === c.groupId);
  const cls = classes.find((x) => x.id === c.classId || x.id === group?.classId);
  const sched = schedules.find((s) => s.id === c.scheduleId);
  const scheduleTime = sched?.time || formatTime(sched?.at) || "";
  const submitted = formatTime(toDate(c.submittedAt) || new Date());

  overlay.querySelector("#detailPane").innerHTML = `
    <div class="detail-sheet">
      <dl class="detail-facts">
        <div class="detail-facts__row">
          <dt>상태</dt>
          <dd><span class="status-text"><span class="status-dot status-dot--${m.tone}"></span>${escapeHtml(m.label)}</span></dd>
        </div>
        <div class="detail-facts__row">
          <dt>제출시간</dt>
          <dd>${escapeHtml(submitted)}</dd>
        </div>
        <div class="detail-facts__row">
          <dt>함께 있는 학생</dt>
          <dd>${escapeHtml(present)}</dd>
        </div>
        <div class="detail-facts__row">
          <dt>빠진 학생</dt>
          <dd>${escapeHtml(absent)}</dd>
        </div>
        <div class="detail-facts__row">
          <dt>전달사항</dt>
          <dd>${escapeHtml(c.note || "(없음)")}</dd>
        </div>
        ${hasPhoto ? `
        <div class="detail-facts__row">
          <dt>사진</dt>
          <dd><button type="button" class="btn btn--table" id="detailPhotoBtn">사진 보기</button></dd>
        </div>` : ""}
      </dl>
    </div>`;

  const photoBtn = overlay.querySelector("#detailPhotoBtn");
  if (photoBtn) {
    photoBtn.onclick = () => {
      openPhotoViewer({
        title: "체크인 사진",
        meta: [
          `${cls?.name || c.className || ""} · ${group?.name || c.groupName || ""}`,
          scheduleTime ? `${scheduleTime} 체크인` : "",
          `제출 ${submitted}`,
        ].filter(Boolean),
        loadUrl: () => resolveCheckinPhotoUrl(c),
        alt: "체크인 사진",
      });
    };
  }
}

init();
bindDownloadAllPhotosButton(document.getElementById("btnDownloadPhotos"));
