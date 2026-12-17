import { db } from "../firebase-core.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  loadGroupContext,
  loadSchedule,
  peekGroupContext,
  peekSchedule,
  readStudentParams,
} from "../student/data.js";
import { markScheduleSubmitted, saveLastCheckin } from "../student/session.js";
import { uploadCheckinPhoto } from "../common/storage-photos.js";
import {
  escapeHtml,
  friendlyError,
  formatTime,
  queryString,
  checkinDocId,
  compressImageFile,
  isWithinWindow,
  schedulePhase,
} from "../common/utils.js";
import { setLoading } from "../common/ui.js";

const app = document.getElementById("app");
const params = readStudentParams();

let ctx = null;
let schedule = null;
let selectedStatus = null;
let photoBlob = null;
let submitting = false;
let lastAttempt = null;

function listHref() {
  return `/checkin/${queryString({ classId: params.classId, groupId: params.groupId })}`;
}

function renderError(title, hint, retry = false) {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 체크인 목록으로</a>
    <div class="empty-state card" style="margin-top:16px">
      <div class="empty-state__title">${escapeHtml(title)}</div>
      <p class="empty-state__hint">${escapeHtml(hint)}</p>
      ${retry ? `<button type="button" class="btn btn--primary btn--lg" id="btnRetry">다시 시도</button>` : ""}
    </div>`;
  app.querySelector("#btnRetry")?.addEventListener("click", renderForm);
}

function renderForm() {
  const students = ctx.students;
  const time = schedule.time || formatTime(schedule.at) || "";
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 체크인 목록으로</a>
    <header class="doc-header">
      <p class="doc-header__kicker">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</p>
      <h1 class="doc-header__title">${escapeHtml(schedule.name || "체크인")} 체크인</h1>
      <p class="doc-header__sub">${escapeHtml(time)}</p>
    </header>

    <div class="form-sheet">
      <section class="form-section">
        <h2 class="form-section__title">1. 함께 있는 조원</h2>
        <div class="student-list" id="studentList">
          ${students.length ? students.map((s) => `
            <label class="student-item">
              <input type="checkbox" name="present" value="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}" checked />
              <span>${escapeHtml(s.name)}</span>
            </label>`).join("") : `<div class="muted" style="padding:12px">등록된 학생이 없습니다. 선생님께 알려 주세요.</div>`}
        </div>
      </section>

      <section class="form-section">
        <h2 class="form-section__title">2. 조 사진 <span class="req">*</span></h2>
        <div class="photo-box">
          <div id="photoPreview" class="muted">사진을 촬영하거나 선택해 주세요.</div>
          <div class="photo-actions" style="margin-top:12px">
            <label class="btn btn--primary">
              사진 촬영 / 선택
              <input type="file" accept="image/*" id="photoInput" class="sr-only" />
            </label>
          </div>
        </div>
      </section>

      <section class="form-section">
        <h2 class="form-section__title">3. 현재 상태 <span class="req">*</span></h2>
        <div class="status-choices" id="statusChoices">
          <button type="button" class="status-choice status-choice--ok" data-status="normal">
            <strong>모두 괜찮아요</strong>
            <span>우리 조 모두 정상적으로 활동 중입니다.</span>
          </button>
          <button type="button" class="status-choice status-choice--warn" data-status="caution">
            <strong>확인이 필요해요</strong>
            <span>몸이 불편하거나 확인할 일이 있습니다.</span>
          </button>
          <button type="button" class="status-choice status-choice--danger" data-status="help">
            <strong>선생님 도움이 필요해요</strong>
            <span>선생님의 확인이나 도움이 필요합니다.</span>
          </button>
        </div>
      </section>

      <section class="form-section">
        <h2 class="form-section__title">4. 전달사항</h2>
        <div class="field" style="margin:0">
          <label class="sr-only" for="note">선생님께 전달할 내용</label>
          <textarea id="note" maxlength="500" placeholder="필요한 내용이 있으면 간단히 적어 주세요."></textarea>
        </div>
      </section>

      <p id="formError" class="form-error"></p>
      <button type="button" class="btn btn--primary btn--block btn--lg" id="btnSubmit">체크인 제출</button>
    </div>
  `;

  photoBlob = null;
  selectedStatus = null;
  submitting = false;
  lastAttempt = null;

  app.querySelector("#photoInput").addEventListener("change", onPhotoPicked);
  app.querySelectorAll("[data-status]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedStatus = btn.dataset.status;
      app.querySelectorAll("[data-status]").forEach((b) => b.classList.toggle("is-selected", b === btn));
    });
  });
  app.querySelector("#btnSubmit").addEventListener("click", onSubmit);
}

async function onPhotoPicked(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    const err = app.querySelector("#formError");
    if (err) err.textContent = "이미지 파일만 선택할 수 있어요.";
    return;
  }
  try {
    photoBlob = await compressImageFile(file, { maxSide: 1280, quality: 0.65 });
    const url = URL.createObjectURL(photoBlob);
    const box = app.querySelector("#photoPreview");
    box.innerHTML = `<img src="${url}" alt="선택한 조 사진 미리보기" />`;
  } catch {
    photoBlob = null;
    const err = app.querySelector("#formError");
    if (err) err.textContent = "사진을 처리할 수 없습니다. 다른 사진으로 시도해 주세요.";
  }
}

function collectStudents() {
  const boxes = Array.from(app.querySelectorAll('input[name="present"]'));
  const present = [];
  const absent = [];
  boxes.forEach((cb) => {
    const row = { id: cb.value, name: cb.dataset.name || "" };
    if (cb.checked) present.push(row);
    else absent.push(row);
  });
  return { present, absent };
}

function showFail() {
  submitting = false;
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 체크인 목록으로</a>
    <div class="empty-state card" style="margin-top:16px">
      <div class="empty-state__title">전송하지 못했습니다.</div>
      <p class="empty-state__hint">인터넷 연결을 확인하고 다시 시도해 주세요.</p>
      <button type="button" class="btn btn--primary btn--lg" id="btnRetry">다시 시도</button>
    </div>`;
  app.querySelector("#btnRetry").addEventListener("click", () => {
    retryLastAttempt();
  });
}

async function retryLastAttempt() {
  if (!lastAttempt) {
    renderForm();
    return;
  }
  submitting = true;
  app.innerHTML = `<div class="loading-state">선생님께 보내는 중...</div>`;
  try {
    await sendCheckin(lastAttempt);
  } catch (e) {
    console.error(e);
    showFail();
  }
}

function setSubmitProgress(text) {
  const btn = app.querySelector("#btnSubmit");
  if (!btn) return;
  btn.disabled = true;
  btn.textContent = text;
}

async function sendCheckin({ present, absent, note, blob, status }) {
  const checkinId = checkinDocId(schedule.id, ctx.group.id);
  setSubmitProgress("사진을 전송하고 있습니다...");
  const { photoPath } = await uploadCheckinPhoto(checkinId, blob);
  setSubmitProgress("선생님께 보내는 중...");

  const payload = {
    classId: ctx.cls.id,
    className: String(ctx.cls.name || "").slice(0, 80),
    groupId: ctx.group.id,
    groupName: String(ctx.group.name || "").slice(0, 80),
    scheduleId: schedule.id,
    scheduleName: String(schedule.name || "").slice(0, 80),
    presentStudentIds: present.map((s) => s.id),
    absentStudentIds: absent.map((s) => s.id),
    presentStudents: present,
    absentStudents: absent,
    status,
    note: note.slice(0, 500),
    photoUrl: "",
    photoPath,
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  await setDoc(doc(db, "checkins", checkinId), payload);

  const submittedAt = Date.now();
  markScheduleSubmitted(ctx.group.id, schedule.id, submittedAt);
  saveLastCheckin({
    classId: ctx.cls.id,
    groupId: ctx.group.id,
    className: ctx.cls.name,
    groupName: ctx.group.name,
    scheduleId: schedule.id,
    scheduleName: schedule.name || "",
    scheduleTime: schedule.time || formatTime(schedule.at) || "",
    submittedAt,
  });
  location.href = `/checkin/complete/${queryString({
    classId: ctx.cls.id,
    groupId: ctx.group.id,
    scheduleId: schedule.id,
  })}`;
}

async function onSubmit() {
  const err = app.querySelector("#formError");
  if (err) err.textContent = "";
  if (submitting) return;

  const now = new Date();
  const hasWindow = schedule.openAt && schedule.closeAt;
  if (hasWindow && !isWithinWindow(now, schedule.openAt, schedule.closeAt)) {
    const phase = schedulePhase(schedule, now);
    err.textContent = phase === "upcoming"
      ? "아직 체크인 시간이 아닙니다."
      : "체크인 시간이 지났습니다.";
    return;
  }
  if (!photoBlob) {
    err.textContent = "우리 조 사진을 촬영하거나 선택해 주세요.";
    return;
  }
  if (!selectedStatus) {
    err.textContent = "현재 상태를 선택해 주세요.";
    return;
  }

  submitting = true;
  const { present, absent } = collectStudents();
  const note = (app.querySelector("#note")?.value || "").trim();
  lastAttempt = {
    present,
    absent,
    note,
    blob: photoBlob,
    status: selectedStatus,
  };

  try {
    await sendCheckin(lastAttempt);
  } catch (e) {
    console.error(e);
    void friendlyError(e);
    showFail();
  }
}

async function boot() {
  if (!params.classId || !params.groupId || !params.scheduleId) {
    location.replace("/");
    return;
  }
  const peekedCtx = peekGroupContext(params.classId, params.groupId);
  const peekedSched = peekSchedule(params.scheduleId);
  if (peekedCtx?.ok && peekedSched) {
    ctx = peekedCtx;
    schedule = peekedSched;
    renderForm();
  } else {
    setLoading(app, "체크인 화면을 준비하는 중...");
  }
  try {
    const [groupCtx, sched] = await Promise.all([
      loadGroupContext(params.classId, params.groupId),
      loadSchedule(params.scheduleId),
    ]);
    if (!groupCtx.ok || !sched) {
      renderError("체크인 정보를 찾을 수 없습니다.", "반, 조 또는 일정이 없거나 삭제되었을 수 있어요.");
      return;
    }
    ctx = groupCtx;
    schedule = sched;
    if (!(peekedCtx?.ok && peekedSched)) renderForm();
  } catch (e) {
    if (!(peekedCtx?.ok && peekedSched)) {
      renderError("화면을 불러오지 못했습니다.", friendlyError(e));
    }
  }
}

boot();
