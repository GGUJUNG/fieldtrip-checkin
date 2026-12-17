import {
  loadGroupContext,
  peekGroupContext,
  readStudentParams,
} from "../student/data.js";
import {
  EVERLAND_MISSION_LIST,
  TOTAL_EVERLAND_MISSIONS,
} from "./everland-data.js";
import {
  everlandMissionDone,
  loadEverlandProgress,
  peekEverlandProgress,
} from "./everland-progress.js";
import { escapeHtml, friendlyError, queryString } from "../common/utils.js";

const app = document.getElementById("app");

function qParams(ctx) {
  return queryString({ classId: ctx.cls.id, groupId: ctx.group.id });
}

function renderAllDone(ctx) {
  const q = qParams(ctx);
  app.innerHTML = `
    <a class="back-link" href="/mission/${q}">← 미션 선택</a>
    <article class="mission-complete-card">
      <p class="mission-kicker">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</p>
      <h1>에버랜드 미션 완료</h1>
      <p class="page-sub">2개의 집합장소 미션을<br>모두 완료했습니다.</p>
      <ul>
        ${EVERLAND_MISSION_LIST.map((m) => `<li>${escapeHtml(m.dayLabel)} · ${escapeHtml(m.title)} · 완료</li>`).join("")}
      </ul>
      <a class="btn btn--primary btn--block" href="/group/${q}">조 홈으로</a>
    </article>`;
}

function renderList(ctx, progress) {
  const q = qParams(ctx);
  const done = progress.totalCompleted || 0;
  const pct = Math.round((done / TOTAL_EVERLAND_MISSIONS) * 100);

  if (done >= TOTAL_EVERLAND_MISSIONS) {
    renderAllDone(ctx);
    return;
  }

  app.innerHTML = `
    <a class="back-link" href="/mission/${q}">← 미션 선택</a>
    <header class="doc-header">
      <p class="doc-header__kicker">에버랜드 미션</p>
      <h1 class="doc-header__title">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</h1>
    </header>
    <div class="mission-progress">
      <div class="mission-progress__label">전체 진행 ${done} / ${TOTAL_EVERLAND_MISSIONS}</div>
      <div class="mission-progress__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${TOTAL_EVERLAND_MISSIONS}" aria-valuenow="${done}">
        <span style="width:${pct}%"></span>
      </div>
    </div>
    <div class="exhibit-grid">
      ${EVERLAND_MISSION_LIST.map((mission) => {
        const isDone = everlandMissionDone(progress, mission.id);
        const tone = isDone ? "exhibit-card--done" : "";
        const state = isDone ? "완료" : "미완료";
        const href = `/mission/everland/play/${queryString({
          classId: ctx.cls.id,
          groupId: ctx.group.id,
          missionId: mission.id,
        })}`;
        return `
          <a class="exhibit-card ${tone}" href="${href}">
            <span class="pick-row__body">
              <div class="exhibit-card__hall">${escapeHtml(mission.dayLabel)}</div>
              <div class="exhibit-card__name">${escapeHtml(mission.title)}</div>
              <div class="exhibit-card__state">${state}</div>
            </span>
            <span class="pick-row__arrow" aria-hidden="true">›</span>
          </a>`;
      }).join("")}
    </div>`;
}

function preloadHintImages() {
  EVERLAND_MISSION_LIST.forEach((m) => {
    if (!m.hintImage) return;
    const img = new Image();
    img.decoding = "async";
    img.src = m.hintImage;
  });
}

async function boot() {
  const { classId, groupId } = readStudentParams();
  if (!classId || !groupId) {
    location.replace("/");
    return;
  }
  const peeked = peekGroupContext(classId, groupId);
  if (peeked) {
    renderList(peeked, peekEverlandProgress(groupId) || { completedMissionIds: [], totalCompleted: 0 });
  }
  preloadHintImages();

  try {
    const [ctx, progress] = await Promise.all([
      loadGroupContext(classId, groupId),
      loadEverlandProgress(groupId),
    ]);
    if (!ctx.ok) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">조를 찾을 수 없습니다</div>
        </div>`;
      return;
    }
    renderList(ctx, progress);
  } catch (e) {
    if (!peeked) {
      app.innerHTML = `
        <a class="back-link" href="/mission/${queryString({ classId, groupId })}">← 미션 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">미션을 불러오지 못했습니다</div>
          <p class="empty-state__hint">${escapeHtml(friendlyError(e))}</p>
        </div>`;
    }
  }
}

boot();
