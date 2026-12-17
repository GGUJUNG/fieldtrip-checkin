import {
  loadGroupContext,
  peekGroupContext,
  readStudentParams,
} from "../student/data.js";
import {
  INDEPENDENCE_EXHIBITS,
  TOTAL_INDEPENDENCE_MISSIONS,
} from "./independence-data.js";
import {
  exhibitStats,
  exhibitStatusText,
  loadIndependenceProgress,
  peekIndependenceProgress,
} from "./progress.js";
import { escapeHtml, friendlyError, queryString } from "../common/utils.js";

const app = document.getElementById("app");

function qParams(extra = {}) {
  return queryString({ classId: extra.classId, groupId: extra.groupId });
}

function exhibitNum(ex) {
  const m = String(ex.hall || "").match(/(\d+)/);
  return m ? m[1].padStart(2, "0") : "";
}

function renderAllDone(ctx) {
  const q = qParams(ctx);
  app.innerHTML = `
    <a class="back-link" href="/mission/${q}">← 미션 선택</a>
    <article class="mission-complete-card">
      <p class="mission-kicker">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</p>
      <h1>독립기념관 미션 완료</h1>
      <p class="page-sub">11개의 미션을 모두 완료했습니다.</p>
      <ul>
        ${INDEPENDENCE_EXHIBITS.map((ex) => `<li>${escapeHtml(ex.hall)} · 완료</li>`).join("")}
      </ul>
      <a class="btn btn--primary btn--block" href="/group/${q}">조 홈으로</a>
    </article>`;
}

function renderList(ctx, progress) {
  const q = qParams({ classId: ctx.cls.id, groupId: ctx.group.id });
  const done = progress.totalCompleted || 0;
  const pct = Math.round((done / TOTAL_INDEPENDENCE_MISSIONS) * 100);

  if (done >= TOTAL_INDEPENDENCE_MISSIONS) {
    renderAllDone(ctx);
    return;
  }

  app.innerHTML = `
    <a class="back-link" href="/mission/${q}">← 미션 선택</a>
    <header class="doc-header">
      <p class="doc-header__kicker">독립기념관 미션</p>
      <h1 class="doc-header__title">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</h1>
    </header>
    <div class="mission-progress">
      <div class="mission-progress__label">전체 진행 ${done} / ${TOTAL_INDEPENDENCE_MISSIONS}</div>
      <div class="mission-progress__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${TOTAL_INDEPENDENCE_MISSIONS}" aria-valuenow="${done}">
        <span style="width:${pct}%"></span>
      </div>
    </div>
    <div class="exhibit-grid">
      ${INDEPENDENCE_EXHIBITS.map((ex) => {
        const stats = exhibitStats(ex, progress);
        const tone = stats.state === "done" ? "exhibit-card--done" : stats.state === "active" ? "exhibit-card--active" : "";
        const href = `/mission/independence/exhibit/${queryString({
          classId: ctx.cls.id,
          groupId: ctx.group.id,
          exhibitId: ex.id,
        })}`;
        return `
          <a class="exhibit-card ${tone}" href="${href}" data-num="${exhibitNum(ex)}">
            <span class="pick-row__body">
              <div class="exhibit-card__hall">${escapeHtml(ex.hall)}</div>
              <div class="exhibit-card__name">${escapeHtml(ex.name)}</div>
              <div class="exhibit-card__count">${stats.done} / ${stats.total}</div>
              <div class="exhibit-card__state">${exhibitStatusText(stats)}</div>
            </span>
            <span class="pick-row__arrow" aria-hidden="true">›</span>
          </a>`;
      }).join("")}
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
    renderList(peeked, peekIndependenceProgress(groupId) || { completedMissionIds: [], totalCompleted: 0 });
  }

  try {
    const [ctx, progress] = await Promise.all([
      loadGroupContext(classId, groupId),
      loadIndependenceProgress(groupId),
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
