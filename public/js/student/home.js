import {
  loadActiveClasses,
  peekClasses,
  warmRoster,
} from "./data.js";
import { escapeHtml, friendlyError, queryString } from "../common/utils.js";

const app = document.getElementById("app");
const loginError = document.getElementById("loginError");
const loginOverlay = document.getElementById("teacherLogin");
const loginForm = document.getElementById("teacherLoginForm");
const teacherBtn = document.getElementById("btnTeacherLogin");

function renderClasses(classes) {
  if (!classes.length) {
    app.innerHTML = `
      <div class="empty-state card">
        <div class="empty-state__title">아직 반이 없습니다</div>
        <p class="empty-state__hint">선생님이 먼저 반을 등록해야 이용할 수 있어요.</p>
      </div>`;
    return;
  }
  app.innerHTML = `
    <header class="doc-header">
      <p class="doc-header__kicker">2026년 사동초 수학여행</p>
      <h1 class="doc-header__title">우리 반을 선택하세요</h1>
    </header>
    <div class="pick-list class-pick-grid">
      ${classes.map((c, i) => `
        <a class="pick-row class-pick-card" href="/groups/${queryString({ classId: c.id })}">
          <span class="pick-row__num">${String(i + 1).padStart(2, "0")}</span>
          <span class="pick-row__body pick-row__title class-pick-card__name">${escapeHtml(c.name)}</span>
          <span class="pick-row__arrow" aria-hidden="true">›</span>
        </a>`).join("")}
    </div>`;
}

function openLogin() {
  loginError.textContent = "";
  loginForm.reset();
  loginOverlay.hidden = false;
  document.getElementById("password")?.focus();
}

function closeLogin() {
  loginOverlay.hidden = true;
}

teacherBtn.addEventListener("click", () => {
  if (teacherBtn.dataset.admin === "1") {
    location.href = "/admin/dashboard/";
    return;
  }
  openLogin();
});

document.getElementById("btnLoginClose").addEventListener("click", closeLogin);
loginOverlay.addEventListener("click", (e) => {
  if (e.target === loginOverlay) closeLogin();
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = document.getElementById("password").value;
  const btn = loginForm.querySelector("button[type=submit]");
  btn.disabled = true;
  loginError.textContent = "";
  try {
    const { loginAdmin, adminLoginError } = await import("../admin/auth.js");
    await loginAdmin(password);
    location.href = "/admin/dashboard/";
  } catch (err) {
    const { adminLoginError } = await import("../admin/auth.js");
    loginError.textContent = adminLoginError(err);
    btn.disabled = false;
  }
});

function markTeacherFromCache() {
  try {
    const raw = sessionStorage.getItem("ftAdminOk.v1");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed?.ok) {
      teacherBtn.textContent = "선생님 관리";
      teacherBtn.dataset.admin = "1";
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

async function markTeacherIfAdmin() {
  if (markTeacherFromCache()) return;
  try {
    const { getCurrentAdmin } = await import("../admin/auth.js");
    if (await getCurrentAdmin()) {
      teacherBtn.textContent = "선생님 관리";
      teacherBtn.dataset.admin = "1";
    }
  } catch {
    /* student path stays as-is */
  }
}

async function boot() {
  const cached = peekClasses();
  if (cached?.length) {
    renderClasses(cached);
    warmRoster();
  }

  // Auth check is not needed for students — defer heavily.
  setTimeout(() => {
    markTeacherIfAdmin();
  }, 1500);

  try {
    const classes = await loadActiveClasses();
    renderClasses(classes);
    warmRoster();
  } catch (e) {
    if (!cached?.length) {
      app.innerHTML = `
        <div class="empty-state card">
          <div class="empty-state__title">반 목록을 불러오지 못했습니다</div>
          <p class="empty-state__hint">${escapeHtml(friendlyError(e))}</p>
        </div>`;
    }
  }
}

boot();
