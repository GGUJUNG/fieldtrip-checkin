import {
  loadClass,
  loadGroupsForClass,
  loadStudentsForGroups,
  peekClass,
  peekGroupsForClass,
  peekStudents,
  readStudentParams,
  studentNamesLine,
  warmRoster,
} from "./data.js";
import { escapeHtml, friendlyError, queryString } from "../common/utils.js";

const app = document.getElementById("app");

function renderPage(cls, groups, students) {
  const withStudents = groups.map((g) => ({
    ...g,
    students: (students || []).filter((s) => s.groupId === g.id),
  }));
  app.innerHTML = `
    <a class="back-link" href="/">← 반 다시 선택</a>
    <header class="doc-header">
      <p class="doc-header__kicker">${escapeHtml(cls.name)}</p>
      <h1 class="doc-header__title">우리 조를 선택하세요</h1>
    </header>
    ${withStudents.length ? `
      <div class="pick-list group-pick-grid">
        ${withStudents.map((g) => `
          <a class="pick-row group-pick-card" href="/group/${queryString({ classId: cls.id, groupId: g.id })}">
            <span class="pick-row__body">
              <div class="pick-row__title group-pick-card__name">${escapeHtml(g.name)}</div>
              <div class="pick-row__sub group-pick-card__members">${escapeHtml(studentNamesLine(g.students) || "등록된 학생이 없습니다")}</div>
            </span>
            <span class="pick-row__arrow" aria-hidden="true">›</span>
          </a>`).join("")}
      </div>` : `
      <div class="empty-state card">
        <div class="empty-state__title">아직 조가 없습니다</div>
        <p class="empty-state__hint">선생님이 조를 등록하면 여기에 나타납니다.</p>
      </div>`}`;
}

async function boot() {
  const { classId } = readStudentParams();
  if (!classId) {
    location.replace("/");
    return;
  }

  const cachedClass = peekClass(classId);
  const cachedGroups = peekGroupsForClass(classId);
  const cachedStudents = peekStudents();
  if (cachedClass && cachedGroups) {
    const set = new Set(cachedGroups.map((g) => g.id));
    const students = (cachedStudents || []).filter((s) => set.has(s.groupId));
    renderPage(cachedClass, cachedGroups, students);
  }

  try {
    const cls = cachedClass || (await loadClass(classId));
    if (!cls) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">반을 찾을 수 없습니다</div>
          <p class="empty-state__hint">반이 없거나 삭제되었을 수 있어요.</p>
        </div>`;
      return;
    }
    const groups = await loadGroupsForClass(cls.id);
    const students = await loadStudentsForGroups(groups.map((g) => g.id));
    renderPage(cls, groups, students);
    warmRoster();
  } catch (e) {
    if (!(cachedClass && cachedGroups)) {
      app.innerHTML = `
        <a class="back-link" href="/">← 반 다시 선택</a>
        <div class="empty-state card" style="margin-top:16px">
          <div class="empty-state__title">조 목록을 불러오지 못했습니다</div>
          <p class="empty-state__hint">${escapeHtml(friendlyError(e))}</p>
        </div>`;
    }
  }
}

boot();
