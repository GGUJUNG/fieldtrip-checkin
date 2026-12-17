import { logoutAdmin } from "./auth.js";

const LINKS = [
  { href: "/admin/dashboard/", label: "대시보드" },
  { href: "/admin/classes/", label: "반·조·학생 관리" },
  { href: "/admin/schedules/", label: "체크인 시간 관리" },
  { href: "/admin/history/", label: "체크인 기록" },
  { href: "/admin/missions/", label: "미션 확인" },
];

export function mountAdminNav(activePath) {
  const el = document.getElementById("adminNav");
  if (!el) return;
  const path = activePath || location.pathname;
  el.innerHTML = `
    <nav class="admin-nav" aria-label="관리 메뉴">
      <div class="brand-mark" style="margin:4px 8px 12px"><span></span> 관리</div>
      ${LINKS.map((l) => `
        <a href="${l.href}" class="${path.startsWith(l.href.replace(/\/$/, "")) ? "is-active" : ""}">${l.label}</a>
      `).join("")}
      <button type="button" class="btn nav-logout" id="btnLogout">로그아웃</button>
    </nav>`;
  el.querySelector("#btnLogout")?.addEventListener("click", () => logoutAdmin());
}
