import { readStudentParams } from "../student/data.js";
import { readLastCheckin } from "../student/session.js";
import { escapeHtml, formatTime, queryString } from "../common/utils.js";

const app = document.getElementById("app");
const params = readStudentParams();

function listHref(classId, groupId) {
  if (classId && groupId) return `/checkin/${queryString({ classId, groupId })}`;
  return "/";
}

function boot() {
  const last = readLastCheckin();
  const classId = last?.classId || params.classId;
  const groupId = last?.groupId || params.groupId;
  const back = listHref(classId, groupId);

  if (!last || (params.scheduleId && last.scheduleId !== params.scheduleId)) {
    app.innerHTML = `
      <div class="complete-wrap">
        <h1 class="page-title">체크인 완료</h1>
        <p class="muted">제출 정보를 이 브라우저에서 찾을 수 없습니다.</p>
        <a class="btn btn--primary" href="${back}">체크인 목록으로</a>
      </div>`;
    return;
  }

  const when = formatTime(new Date(last.submittedAt));
  app.innerHTML = `
    <div class="complete-wrap">
      <h1 class="page-title">체크인 완료</h1>
      <p class="complete-meta">${escapeHtml(last.className)} · ${escapeHtml(last.groupName)}</p>
      <p class="complete-note">
        ${escapeHtml(last.scheduleName || "체크인")} 체크인을 선생님께 전송했습니다.
      </p>
      <p class="muted">${escapeHtml(when)} 제출</p>
      <div style="margin-top:20px">
        <a class="btn btn--primary btn--block" href="${back}">체크인 목록으로</a>
      </div>
    </div>`;
}

boot();
