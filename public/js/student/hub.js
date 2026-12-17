import {
  loadGroupContext,
  peekGroupContext,
  readStudentParams,
  studentNamesLine,
} from "./data.js";
import {
  loadIndependenceProgress,
  peekIndependenceProgress,
  warmMissionProgress,
  TOTAL_INDEPENDENCE_MISSIONS,
} from "../mission/progress.js";
import { escapeHtml, friendlyError, queryString } from "../common/utils.js";

const app = document.getElementById("app");

function missionStatusLine(progress) {
  const n = progress?.totalCompleted || 0;
  if (n <= 0) return "독립기념관 미션을 수행합니다.";
  if (n >= TOTAL_INDEPENDENCE_MISSIONS) return "독립기념관 미션 모두 완료";
  return `독립기념관 ${n} / ${TOTAL_INDEPENDENCE_MISSIONS} 완료`;
}

function renderHub(ctx, progress) {
  const q = queryString({ classId: ctx.cls.id, groupId: ctx.group.id });
  const names = studentNamesLine(ctx.students);
  app.innerHTML = `
    <a class="back-link" href="/groups/${queryString({ classId: ctx.cls.id })}">← 조 다시 선택</a>
    <header class="student-head">
      <div class="student-head__class">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</div>
      <p class="student-head__members">${escapeHtml(names || "등록된 학생이 없습니다")}</p>
    </header>
    <div class="menu-list hub-grid">
      <a class="menu-row hub-card hub-card--checkin" href="/checkin/${q}">
        <span class="menu-row__body">
          <div class="menu-row__title">수학여행 조별 체크인</div>
          <div class="menu-row__desc">정해진 시간에 사진과 현재 상태를 제출합니다.</div>
        </span>
        <span class="pick-row__arrow" aria-hidden="true">›</span>
      </a>
      <a class="menu-row hub-card hub-card--mission" href="/mission/${q}">
        <span class="menu-row__body">
          <div class="menu-row__title">미션</div>
          <div class="menu-row__desc">${missionStatusLine(progress)}</div>
        </span>
        <span class="pick-row__arrow" aria-hidden="true">›</span>
      </a>
    </div>`;
}

async function boot() {
  const { classId, groupId } = readStudentParams();
  if (!classId || !groupId) {
    location.replace("/");
    return;
  }
  const peeked = peekGroupContext(classId, groupId);
  if (peeked) renderHub(peeked);
  warmMissionProgress(groupId);

  try {
    const ctx = await loadGroupContext(classId, groupId);
    if (!ctx.ok) {
      app.innerHTML = `
        <a class="back-link" href="${classId ? `/groups/${queryString({ classId })}` : "/"}">← 조 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">조를 찾을 수 없습니다</div>
        </div>`;
      return;
    }
    renderHub(ctx);
    const cached = peekIndependenceProgress(groupId);
    if (cached) renderHub(ctx, cached);
    try {
      const progress = await loadIndependenceProgress(groupId);
      renderHub(ctx, progress);
    } catch {
      /* hub still works without mission progress */
    }
  } catch (e) {
    if (!peeked) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">화면을 불러오지 못했습니다</div>
          <p class="empty-state__hint">${escapeHtml(friendlyError(e))}</p>
        </div>`;
    }
  }
}

boot();
