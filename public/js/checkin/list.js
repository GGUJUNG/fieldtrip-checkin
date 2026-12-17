import {
  loadGroupContext,
  loadActiveSchedules,
  peekGroupContext,
  peekSchedules,
  readStudentParams,
  warmSchedules,
} from "../student/data.js";
import { isScheduleSubmitted } from "../student/session.js";
import {
  escapeHtml,
  friendlyError,
  formatTime,
  queryString,
  schedulePhase,
} from "../common/utils.js";
import { setLoading } from "../common/ui.js";

const app = document.getElementById("app");

function scheduleLabel(s) {
  return s.time || formatTime(s.at) || "";
}

function renderCard(s, index, ctx) {
  const submitted = isScheduleSubmitted(ctx.group.id, s.id);
  const phase = submitted ? "submitted" : schedulePhase(s);
  const q = queryString({
    classId: ctx.cls.id,
    groupId: ctx.group.id,
    scheduleId: s.id,
  });
  const time = escapeHtml(scheduleLabel(s));
  const name = escapeHtml(s.name || "체크인");
  const desc = s.description ? `<div class="sched-row__desc sched-card__desc">${escapeHtml(s.description)}</div>` : "";
  const rowClass = phase === "submitted" ? "sched-row sched-card sched-card--done"
    : phase === "upcoming" ? "sched-row sched-card sched-card--upcoming"
    : phase === "closed" ? "sched-row sched-card sched-card--closed"
    : "sched-row sched-card sched-card--open";

  let statusHtml = "";
  let actionHtml = "";
  if (phase === "submitted") {
    const stillOpen = schedulePhase(s) === "open";
    statusHtml = `<span class="status-text"><span class="status-dot status-dot--ok"></span>완료</span>`;
    if (stillOpen) actionHtml = `<a class="btn btn--block" href="/checkin/form/${q}">다시 제출</a>`;
  } else if (phase === "upcoming") {
    statusHtml = `<span class="status-text status-text--muted">예정</span>`;
  } else if (phase === "closed") {
    statusHtml = `<span class="status-text status-text--muted">마감</span>`;
  } else {
    statusHtml = `<span class="status-text"><span class="status-dot status-dot--ok"></span>체크인 가능</span>`;
    actionHtml = `<a class="btn btn--primary btn--block" href="/checkin/form/${q}">체크인하기</a>`;
  }

  return `
    <article class="${rowClass}">
      <div class="sched-row__time sched-card__time">${time}</div>
      <div class="sched-row__body">
        <div class="sched-row__name sched-card__kicker">${name}</div>
        ${desc}
        ${phase === "upcoming" ? `<p class="sched-card__hint">아직 체크인 시간이 아닙니다.</p>` : ""}
        ${phase === "closed" ? `<p class="sched-card__hint">체크인 시간이 지났습니다.</p>` : ""}
        ${phase === "open" ? `<p class="sched-card__hint sched-card__hint--now">지금 체크인해 주세요.</p>` : ""}
        ${actionHtml}
      </div>
      <div class="sched-row__status">${statusHtml}</div>
    </article>`;
}

function renderList(ctx, schedules) {
  const hub = `/group/${queryString({ classId: ctx.cls.id, groupId: ctx.group.id })}`;
  app.innerHTML = `
    <a class="back-link" href="${hub}">← ${escapeHtml(ctx.cls.name)} ${escapeHtml(ctx.group.name)} 홈</a>
    <header class="doc-header">
      <p class="doc-header__kicker">${escapeHtml(ctx.cls.name)} · ${escapeHtml(ctx.group.name)}</p>
      <h1 class="doc-header__title">수학여행 조별 체크인</h1>
      <p class="doc-header__sub">오늘 체크인</p>
    </header>
    ${schedules.length ? `
      <div class="sched-list">
        ${schedules.map((s, i) => renderCard(s, i, ctx)).join("")}
      </div>` : `
      <div class="empty-state card">
        <div class="empty-state__title">등록된 체크인 일정이 없습니다</div>
        <p class="empty-state__hint">선생님이 일정을 등록하면 여기에 나타납니다.</p>
      </div>`}`;
}

async function boot() {
  const { classId, groupId } = readStudentParams();
  if (!classId || !groupId) {
    location.replace("/");
    return;
  }
  const peekedCtx = peekGroupContext(classId, groupId);
  const peekedSchedules = peekSchedules();
  if (peekedCtx && peekedSchedules) renderList(peekedCtx, peekedSchedules);
  else setLoading(app, "체크인 일정을 불러오는 중...");
  warmSchedules();

  try {
    const [ctx, schedules] = await Promise.all([
      loadGroupContext(classId, groupId),
      loadActiveSchedules(),
    ]);
    if (!ctx.ok) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">조를 찾을 수 없습니다</div>
        </div>`;
      return;
    }
    renderList(ctx, schedules);
  } catch (e) {
    if (!(peekedCtx && peekedSchedules)) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">일정을 불러오지 못했습니다</div>
          <p class="empty-state__hint">${escapeHtml(friendlyError(e))}</p>
        </div>`;
    }
  }
}

boot();
