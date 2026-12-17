import {
  loadGroupContext,
  peekGroupContext,
  readStudentParams,
} from "../student/data.js";
import { everlandMissionById } from "./everland-data.js";
import {
  loadEverlandProgress,
  normalizeEverlandProgress,
  patchEverlandProgress,
  peekEverlandProgress,
} from "./everland-progress.js";
import { callFunction } from "../firebase-functions.js";
import { compressImageFile, escapeHtml, friendlyError, queryString } from "../common/utils.js";
import { everlandMissionPhotoPath, uploadEverlandMissionPhoto } from "../common/storage-photos.js";
import { openPhotoViewer } from "../common/ui.js";

const app = document.getElementById("app");
const params = readStudentParams();
const missionId = (new URLSearchParams(location.search).get("missionId") || "").trim();

let ctx = null;
let mission = null;
let progress = { completedMissionIds: [] };
let view = "play";
let hintOpen = false;
let photoBlob = null;
let photoPreviewUrl = "";
let pendingPhotoPath = "";
let submitting = false;

function listHref() {
  return `/mission/everland/${queryString({ classId: params.classId, groupId: params.groupId })}`;
}

function isDone() {
  return (progress.completedMissionIds || []).includes(mission?.id);
}

function renderError(title, hint) {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 에버랜드 미션</a>
    <div class="empty-state card" style="margin-top:16px">
      <div class="empty-state__title">${escapeHtml(title)}</div>
      <p class="empty-state__hint">${escapeHtml(hint)}</p>
    </div>`;
}

function renderSuccess() {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 에버랜드 미션</a>
    <article class="mission-play">
      <p class="mission-sheet-head__line">${escapeHtml(mission.dayLabel)}</p>
      <h2>${escapeHtml(mission.title)}</h2>
      <div class="mission-feedback mission-feedback--ok">${escapeHtml(mission.successMessage)}</div>
      <a class="btn btn--primary btn--block" href="${listHref()}">목록으로</a>
    </article>`;
}

function renderDoneReadOnly() {
  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 에버랜드 미션</a>
    <article class="mission-play">
      <p class="mission-sheet-head__line">${escapeHtml(mission.dayLabel)}</p>
      <h2>${escapeHtml(mission.title)}</h2>
      <div class="mission-feedback mission-feedback--ok">제출 완료</div>
      <p class="muted">이 미션은 이미 완료되었습니다.</p>
      <a class="btn btn--block" href="${listHref()}">목록으로</a>
    </article>`;
}

function renderPlay() {
  if (view === "success") {
    renderSuccess();
    return;
  }
  if (isDone()) {
    renderDoneReadOnly();
    return;
  }

  const preview = photoPreviewUrl
    ? `<img src="${photoPreviewUrl}" alt="선택한 사진 미리보기" />`
    : `<div class="muted">사진을 촬영하거나 선택해 주세요.</div>`;

  const hintPanel = hintOpen
    ? `<div class="everland-hint-panel is-open">
        <button type="button" class="everland-hint-img-btn" id="hintImgBtn" aria-label="힌트 이미지 크게 보기">
          <img class="everland-hint-img" src="${escapeHtml(mission.hintImage)}" alt="집합장소 안내 지도" />
        </button>
      </div>`
    : "";

  app.innerHTML = `
    <a class="back-link" href="${listHref()}">← 에버랜드 미션</a>
    <div class="mission-sheet-head">
      <div class="mission-sheet-head__line">${escapeHtml(mission.dayLabel)}</div>
      <div class="mission-sheet-head__step">${escapeHtml(mission.title)}</div>
    </div>
    <article class="mission-play">
      <p class="mission-play__prompt">${escapeHtml(mission.prompt)}</p>
      <button type="button" class="btn btn--block" id="btnHint">${hintOpen ? "힌트 닫기" : "집합장소 힌트 보기"}</button>
      ${hintPanel}
      <div class="photo-box" style="margin-top:16px">
        <div id="photoPreview">${preview}</div>
        <div class="photo-actions" style="margin-top:12px">
          <label class="btn btn--primary">
            사진 촬영 / 선택
            <input type="file" accept="image/*" id="photoInput" class="sr-only" />
          </label>
          <button type="button" class="btn btn--primary btn--lg" id="btnSubmitPhoto" ${photoBlob ? "" : "disabled"}>이 사진 제출하기</button>
        </div>
      </div>
      ${submitting ? `<p class="muted" style="margin-top:12px">사진을 전송하고 있습니다...</p>` : ""}
      ${view === "fail" ? `<p class="mission-feedback mission-feedback--bad" style="margin-top:12px">전송하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.</p>` : ""}
    </article>`;

  app.querySelector("#btnHint")?.addEventListener("click", () => {
    hintOpen = !hintOpen;
    renderPlay();
  });
  app.querySelector("#hintImgBtn")?.addEventListener("click", () => {
    openPhotoViewer({
      title: "집합장소 안내",
      meta: [mission.dayLabel, mission.title],
      loadUrl: () => Promise.resolve(mission.hintImage),
      alt: "집합장소 안내 지도",
    });
  });
  app.querySelector("#photoInput")?.addEventListener("change", onPhotoPicked);
  app.querySelector("#btnSubmitPhoto")?.addEventListener("click", onSubmitPhoto);
}

async function onPhotoPicked(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    view = "fail";
    renderPlay();
    return;
  }
  try {
    photoBlob = await compressImageFile(file, { maxSide: 1600, quality: 0.78 });
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = URL.createObjectURL(photoBlob);
    pendingPhotoPath = "";
    view = "play";
    renderPlay();
  } catch {
    photoBlob = null;
    view = "fail";
    renderPlay();
  }
}

async function sendPhoto() {
  if (!photoBlob) throw new Error("no-photo");
  pendingPhotoPath = pendingPhotoPath || everlandMissionPhotoPath(ctx.group.id, mission.id);
  await uploadEverlandMissionPhoto(ctx.group.id, mission.id, photoBlob, pendingPhotoPath);
  const res = await callFunction("completeMissionPhoto", {
    missionId: mission.id,
    groupId: ctx.group.id,
    photoStoragePath: pendingPhotoPath,
  });
  return res.data || {};
}

async function onSubmitPhoto() {
  if (submitting || !photoBlob || isDone()) return;
  submitting = true;
  view = "play";
  renderPlay();
  try {
    await sendPhoto();
    const ids = [...new Set([...(progress.completedMissionIds || []), mission.id])];
    progress = patchEverlandProgress(ctx.group.id, { completedMissionIds: ids });
    photoBlob = null;
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = "";
    pendingPhotoPath = "";
    submitting = false;
    view = "success";
    renderPlay();
  } catch (e) {
    console.error(e);
    submitting = false;
    view = "fail";
    renderPlay();
  }
}

async function boot() {
  if (!params.classId || !params.groupId || !missionId) {
    location.replace(params.classId && params.groupId ? listHref() : "/");
    return;
  }
  mission = everlandMissionById(missionId);
  if (!mission) {
    location.replace(listHref());
    return;
  }

  const peeked = peekGroupContext(params.classId, params.groupId);
  if (peeked) {
    ctx = peeked;
    const cached = peekEverlandProgress(params.groupId);
    if (cached) progress = cached;
    renderPlay();
  }

  try {
    const [groupCtx, prog] = await Promise.all([
      loadGroupContext(params.classId, params.groupId),
      loadEverlandProgress(params.groupId),
    ]);
    if (!groupCtx.ok) {
      renderError("조를 찾을 수 없습니다.", "반 또는 조 정보가 없습니다.");
      return;
    }
    ctx = groupCtx;
    progress = prog;
    if (view !== "success") renderPlay();
  } catch (e) {
    if (!peeked) renderError("미션을 불러오지 못했습니다.", friendlyError(e));
  }
}

boot();
