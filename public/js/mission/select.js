import {
  loadGroupContext,
  peekGroupContext,
  readStudentParams,
} from "../student/data.js";
import {
  loadIndependenceProgress,
  peekIndependenceProgress,
  overallStatusText,
  TOTAL_INDEPENDENCE_MISSIONS,
} from "./progress.js";
import {
  everlandStatusText,
  loadEverlandProgress,
  peekEverlandProgress,
  TOTAL_EVERLAND_MISSIONS,
} from "./everland-progress.js";
import { warmMissionProgress } from "./progress.js";
import { escapeHtml, friendlyError, queryString } from "../common/utils.js";

const app = document.getElementById("app");

function renderMissions(ctx, indepProgress, everlandProgress) {
  const q = queryString({ classId: ctx.cls.id, groupId: ctx.group.id });
  const hub = `/group/${q}`;
  const n = indepProgress?.totalCompleted || 0;
  const status = overallStatusText(indepProgress || { totalCompleted: 0 });
  const tone = n >= TOTAL_INDEPENDENCE_MISSIONS
    ? "mission-card__status--done"
    : n > 0
      ? "mission-card__status--active"
      : "";
  const startLabel = n <= 0 ? "미션 시작" : n >= TOTAL_INDEPENDENCE_MISSIONS ? "결과 보기" : "이어하기";

  const en = everlandProgress?.totalCompleted || 0;
  const everlandStatus = everlandStatusText(everlandProgress || { totalCompleted: 0 });
  const everlandTone = en >= TOTAL_EVERLAND_MISSIONS
    ? "mission-card__status--done"
    : en > 0
      ? "mission-card__status--active"
      : "";
  const everlandLabel = en <= 0 ? "미션 시작" : en >= TOTAL_EVERLAND_MISSIONS ? "결과 보기" : "이어하기";

  app.innerHTML = `
    <a class="back-link" href="${hub}">← ${escapeHtml(ctx.cls.name)} ${escapeHtml(ctx.group.name)} 홈</a>
    <header class="student-head">
      <div class="student-head__class">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</div>
      <h1 class="page-title">미션</h1>
    </header>
    <div class="menu-list mission-grid">
      <article class="menu-row mission-card">
        <div class="menu-row__body">
          <h2>독립기념관 미션</h2>
          <p class="mission-card__status ${tone}">${escapeHtml(status)}</p>
        </div>
        <a class="btn btn--primary" href="/mission/independence/${q}">${startLabel}</a>
      </article>
      <article class="menu-row mission-card">
        <div class="menu-row__body">
          <h2>에버랜드 미션</h2>
          <p class="mission-card__status ${everlandTone}">${escapeHtml(everlandStatus)}</p>
        </div>
        <a class="btn btn--primary" href="/mission/everland/${q}">${everlandLabel}</a>
      </article>
    </div>`;
}

async function boot() {
  const { classId, groupId } = readStudentParams();
  if (!classId || !groupId) {
    location.replace("/");
    return;
  }
  const peeked = peekGroupContext(classId, groupId);
  if (peeked) {
    renderMissions(
      peeked,
      peekIndependenceProgress(groupId) || { totalCompleted: 0 },
      peekEverlandProgress(groupId) || { totalCompleted: 0 }
    );
  }
  warmMissionProgress(groupId);

  try {
    const ctx = await loadGroupContext(classId, groupId);
    if (!ctx.ok) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">조를 찾을 수 없습니다</div>
        </div>`;
      return;
    }
    let indepProgress = { totalCompleted: 0, completedMissionIds: [] };
    let everlandProgress = { totalCompleted: 0, completedMissionIds: [] };
    try {
      [indepProgress, everlandProgress] = await Promise.all([
        loadIndependenceProgress(groupId),
        loadEverlandProgress(groupId),
      ]);
    } catch {
      /* progress is optional on this screen */
    }
    renderMissions(ctx, indepProgress, everlandProgress);
  } catch (e) {
    if (!peeked) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">미션을 불러오지 못했습니다</div>
          <p class="empty-state__hint">${escapeHtml(friendlyError(e))}</p>
        </div>`;
    }
  }
}

boot();
