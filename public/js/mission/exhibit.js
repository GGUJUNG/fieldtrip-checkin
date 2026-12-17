import {
  loadGroupContext,
  peekGroupContext,
  readStudentParams,
} from "../student/data.js";
import { exhibitById, missionById } from "./independence-data.js";
import { loadIndependenceProgress, normalizeIndependenceProgress, patchIndependenceProgress, peekIndependenceProgress } from "./progress.js";
import { callFunction } from "../firebase-functions.js";
import { compressImageFile, escapeHtml, friendlyError, queryString } from "../common/utils.js";
import { missionPhotoPath, uploadMissionPhoto } from "../common/storage-photos.js";

const app = document.getElementById("app");
const params = readStudentParams();
const exhibitId = (new URLSearchParams(location.search).get("exhibitId") || "").trim();

let ctx = null;
let exhibit = null;
let progress = { completedMissionIds: [] };
let view = "play";
let successMission = null;
let feedback = "";
let photoBlob = null;
let photoPreviewUrl = "";
let pendingPhotoPath = "";
let submitting = false;

function listHref() {
  return `/mission/independence/${queryString({ classId: params.classId, groupId: params.groupId })}`;
}

function hubHref() {
  return `/group/${queryString({ classId: params.classId, groupId: params.groupId })}`;
}

function completedSet() {
  return new Set(progress.completedMissionIds || []);
}

function firstOpenIndex() {
  const done = completedSet();
  return exhibit.missionIds.findIndex((id) => !done.has(id));
}

function currentMission() {
  const idx = firstOpenIndex();
  if (idx < 0) return null;
  return missionById(exhibit.missionIds[idx]);
}

function renderError(title, hint, retryFn) {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 전시관 목록</a>
    <div class="empty-state card" style="margin-top:16px">
      <div class="empty-state__title">${escapeHtml(title)}</div>
      <p class="empty-state__hint">${escapeHtml(hint)}</p>
      ${retryFn ? `<button type="button" class="btn btn--primary btn--lg" id="btnRetry">다시 시도</button>` : ""}
    </div>`;
  app.querySelector("#btnRetry")?.addEventListener("click", retryFn);
}

function renderAllDone() {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 전시관 목록</a>
    <article class="mission-complete-card">
      <p class="mission-kicker">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</p>
      <h1>독립기념관 미션 완료</h1>
      <p class="page-sub">11개의 미션을 모두 완료했습니다.</p>
      <a class="btn btn--primary btn--block" href="${hubHref()}">조 홈으로</a>
    </article>`;
}

function renderExhibitDone() {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 전시관 목록</a>
    <article class="mission-complete-card">
      <p class="mission-kicker">${escapeHtml(exhibit.hall)} · ${escapeHtml(exhibit.name)}</p>
      <h1>${escapeHtml(exhibit.hall)} 완료</h1>
      <p class="page-sub">${exhibit.missionIds.length}개 미션을 모두 완료했습니다.</p>
      <p class="muted">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</p>
      <a class="btn btn--primary btn--block" href="${listHref()}" style="margin-top:18px">전시관 목록으로</a>
    </article>`;
}

function dotsHtml(activeIndex) {
  const done = completedSet();
  return exhibit.missionIds.map((id, i) => {
    const cls = done.has(id) ? "is-done" : i === activeIndex ? "is-current" : "";
    return `<span class="${cls}"></span>`;
  }).join("");
}

function historyHtml(activeIndex) {
  const done = completedSet();
  return exhibit.missionIds.map((id, i) => {
    const mission = missionById(id);
    const ok = done.has(id);
    const label = ok ? "완료" : "미완료";
    return `
      <div class="mission-done-row ${ok ? "" : "mission-done-row--todo"}">
        <span>미션 ${i + 1}${mission ? ` · ${escapeHtml(mission.title)}` : ""}</span>
        <span>${label}</span>
      </div>`;
  }).join("");
}

function applyLocalComplete(missionId) {
  const ids = [...new Set([...(progress.completedMissionIds || []), missionId])];
  progress = patchIndependenceProgress(ctx.group.id, { completedMissionIds: ids });
}

function renderShell(missionIndex, bodyInner) {
  const n = exhibit.missionIds.length;
  const idx = Math.max(0, missionIndex);
  const pct = Math.round(((idx + (view === "success" ? 1 : 0)) / n) * 100);
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 전시관 목록</a>
    <div class="mission-sheet-head">
      <div class="mission-sheet-head__line">${escapeHtml(exhibit.hall)} / ${escapeHtml(exhibit.name)}</div>
      <div class="mission-sheet-head__step">MISSION ${String(Math.min(idx + 1, n)).padStart(2, "0")} · ${Math.min(idx + 1, n)} / ${n}</div>
    </div>
    <div class="mission-progress">
      <div class="mission-progress__label">미션 ${Math.min(idx + 1, n)} / ${n}</div>
      <div class="mission-progress__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${idx + 1}">
        <span style="width:${pct}%"></span>
      </div>
    </div>
    <div class="mission-dots" aria-hidden="true">${dotsHtml(view === "success" ? -1 : idx)}</div>
    <div class="mission-done-list">${historyHtml(view === "success" ? -1 : idx)}</div>
    <article class="mission-play">
      ${bodyInner}
    </article>`;
}

function renderPlay() {
  if (view === "success" && successMission) {
    const idx = exhibit.missionIds.indexOf(successMission.id);
    const hasNext = currentMission();
    const allDone = (progress.totalCompleted || 0) >= 11;
    const successText = successMission.type === "photo"
      ? (successMission.successMessage || "사진 미션 완료")
      : "정답입니다";
    const nextLabel = hasNext ? "다음 미션 →" : allDone ? "완료 확인 →" : "전시관 목록으로";
    renderShell(idx < 0 ? 0 : idx, `
      <h2>${escapeHtml(successMission.title)}</h2>
      <div class="mission-feedback mission-feedback--ok">${escapeHtml(successText)}<br>미션 완료</div>
      <button type="button" class="btn btn--primary btn--lg btn--block" id="btnNext">${nextLabel}</button>`);
    app.querySelector("#btnNext")?.addEventListener("click", onNext);
    return;
  }

  const mission = currentMission();
  if (!mission) {
    if ((progress.totalCompleted || 0) >= 11) renderAllDone();
    else renderExhibitDone();
    return;
  }
  const idx = firstOpenIndex();
  let body = `<h2>${escapeHtml(mission.title)}</h2>
    <p class="mission-play__prompt">${escapeHtml(mission.prompt)}</p>`;
  if (mission.type === "answer") {
    body += `
      <form id="answerForm">
        <label class="sr-only" for="answerInput">답을 입력하세요</label>
        <input class="mission-answer-input" id="answerInput" name="answer" maxlength="80" autocomplete="off" placeholder="답을 입력하세요" />
        ${feedback ? `<p class="mission-feedback mission-feedback--bad">${escapeHtml(feedback)}</p>` : ""}
        <button type="submit" class="btn btn--primary btn--lg btn--block" id="btnCheck">정답 확인</button>
      </form>`;
  } else {
    const preview = photoPreviewUrl
      ? `<img src="${photoPreviewUrl}" alt="선택한 사진 미리보기" />`
      : `<div class="muted">사진을 촬영하거나 선택해 주세요.</div>`;
    body += `
      <p class="mission-photo-note">사진 촬영 시 다른 관람객에게 방해되지 않도록 해 주세요.<br>전시관 안에서는 플래시를 사용하지 마세요.</p>
      <div class="photo-box">
        <div id="photoPreview">${preview}</div>
        <div class="photo-actions" style="margin-top:12px">
          <label class="btn btn--primary">
            사진 촬영 / 선택
            <input type="file" accept="image/*" id="photoInput" class="sr-only" />
          </label>
          <button type="button" class="btn btn--primary btn--lg" id="btnSubmitPhoto" ${photoBlob ? "" : "disabled"}>이 사진 제출하기</button>
        </div>
      </div>
      ${feedback ? `<p class="mission-feedback mission-feedback--bad" style="margin-top:12px">${escapeHtml(feedback)}</p>` : ""}`;
  }
  renderShell(idx, body);
  if (mission.type === "answer") {
    app.querySelector("#answerForm").addEventListener("submit", (e) => {
      e.preventDefault();
      onCheckAnswer();
    });
    app.querySelector("#answerInput")?.focus();
  } else {
    app.querySelector("#photoInput")?.addEventListener("change", onPhotoPicked);
    app.querySelector("#btnSubmitPhoto")?.addEventListener("click", onSubmitPhoto);
  }
}

function onNext() {
  feedback = "";
  photoBlob = null;
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = "";
  pendingPhotoPath = "";
  successMission = null;
  view = "play";
  if (!currentMission()) {
    if ((progress.totalCompleted || 0) >= 11) {
      renderAllDone();
      return;
    }
    renderExhibitDone();
    return;
  }
  renderPlay();
}

async function onCheckAnswer() {
  if (submitting) return;
  const mission = currentMission();
  if (!mission || mission.type !== "answer") return;
  const input = app.querySelector("#answerInput");
  const answer = (input?.value || "").trim();
  if (!answer) {
    feedback = "답을 입력해 주세요.";
    renderPlay();
    return;
  }
  submitting = true;
  const btn = app.querySelector("#btnCheck");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "확인 중...";
  }
  try {
    const res = await callFunction("checkMissionAnswer", {
      missionId: mission.id,
      groupId: ctx.group.id,
      answer,
    });
    const data = res.data || {};
    if (!data.correct) {
      feedback = "아직 정답이 아닙니다.\n전시물을 다시 살펴보세요.";
      submitting = false;
      renderPlay();
      const again = app.querySelector("#answerInput");
      if (again) again.value = answer;
      return;
    }
    applyLocalComplete(mission.id);
    successMission = mission;
    view = "success";
    feedback = "";
    submitting = false;
    renderPlay();
  } catch (e) {
    console.error(e);
    submitting = false;
    feedback = friendlyError(e);
    renderPlay();
  }
}

async function onPhotoPicked(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    feedback = "이미지 파일만 선택할 수 있어요.";
    renderPlay();
    return;
  }
  try {
    photoBlob = await compressImageFile(file, { maxSide: 1600, quality: 0.78 });
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = URL.createObjectURL(photoBlob);
    pendingPhotoPath = "";
    feedback = "";
    renderPlay();
  } catch {
    photoBlob = null;
    feedback = "사진을 처리할 수 없습니다. 다른 사진으로 시도해 주세요.";
    renderPlay();
  }
}

async function sendPhoto() {
  const mission = currentMission();
  if (!mission || mission.type !== "photo" || !photoBlob) throw new Error("no-photo");
  pendingPhotoPath = pendingPhotoPath || missionPhotoPath(ctx.group.id, mission.id);
  await uploadMissionPhoto(ctx.group.id, mission.id, photoBlob, pendingPhotoPath);
  const res = await callFunction("completeMissionPhoto", {
    missionId: mission.id,
    groupId: ctx.group.id,
    photoStoragePath: pendingPhotoPath,
  });
  return res.data || {};
}

async function onSubmitPhoto() {
  if (submitting || !photoBlob) return;
  submitting = true;
  const btn = app.querySelector("#btnSubmitPhoto");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "사진을 전송하고 있습니다...";
  }
  try {
    const mission = currentMission();
    await sendPhoto();
    applyLocalComplete(mission.id);
    successMission = mission;
    view = "success";
    feedback = "";
    photoBlob = null;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = "";
    pendingPhotoPath = "";
    submitting = false;
    renderPlay();
  } catch (e) {
    console.error(e);
    submitting = false;
    showPhotoFail();
  }
}

function showPhotoFail() {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 전시관 목록</a>
    <div class="empty-state card" style="margin-top:16px">
      <div class="empty-state__title">전송하지 못했습니다.</div>
      <p class="empty-state__hint">인터넷 연결을 확인하고 다시 시도해 주세요.</p>
      <button type="button" class="btn btn--primary btn--lg" id="btnRetry">다시 시도</button>
    </div>`;
  app.querySelector("#btnRetry").addEventListener("click", async () => {
    if (!photoBlob) {
      view = "play";
      renderPlay();
      return;
    }
    app.innerHTML = `<div class="loading-state">사진을 전송하고 있습니다...</div>`;
    submitting = true;
    try {
      const mission = currentMission();
      await sendPhoto();
      applyLocalComplete(mission.id);
      successMission = mission;
      view = "success";
      feedback = "";
      photoBlob = null;
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = "";
      pendingPhotoPath = "";
      submitting = false;
      renderPlay();
    } catch (e) {
      console.error(e);
      submitting = false;
      showPhotoFail();
    }
  });
}

async function boot() {
  if (!params.classId || !params.groupId || !exhibitId) {
    location.replace(params.classId && params.groupId ? listHref() : "/");
    return;
  }
  exhibit = exhibitById(exhibitId);
  if (!exhibit) {
    location.replace(listHref());
    return;
  }
  const peeked = peekGroupContext(params.classId, params.groupId);
  if (peeked) {
    ctx = peeked;
    const cached = peekIndependenceProgress(params.groupId);
    if (cached) progress = cached;
    renderPlay();
  }
  try {
    const [groupCtx, prog] = await Promise.all([
      loadGroupContext(params.classId, params.groupId),
      loadIndependenceProgress(params.groupId),
    ]);
    if (!groupCtx.ok) {
      renderError("조를 찾을 수 없습니다.", "반 또는 조 정보가 없습니다.");
      return;
    }
    ctx = groupCtx;
    if (view === "success") {
      const ids = new Set([
        ...(prog.completedMissionIds || []),
        ...(progress.completedMissionIds || []),
      ]);
      progress = normalizeIndependenceProgress({ completedMissionIds: [...ids] });
    } else {
      progress = prog;
      view = "play";
      renderPlay();
    }
  } catch (e) {
    if (!peeked) renderError("미션을 불러오지 못했습니다.", friendlyError(e));
  }
}

boot();
