import { authReady, getCurrentAdmin, loginAdmin, adminLoginError } from "./auth.js";
import { qs } from "../common/utils.js";

await authReady();

const params = new URLSearchParams(location.search);
const errEl = qs("#loginError");
if (params.get("error") === "forbidden") {
  errEl.textContent = "관리자 권한이 없는 계정입니다.";
} else if (params.get("error") === "network") {
  errEl.textContent = "인터넷 연결을 확인해 주세요.";
}

if (await getCurrentAdmin()) {
  location.replace("/admin/dashboard/");
}

qs("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = qs("#password").value;
  const btn = e.submitter || qs("#loginForm button[type=submit]");
  btn.disabled = true;
  errEl.textContent = "";
  try {
    await loginAdmin(password);
    location.href = "/admin/dashboard/";
  } catch (err) {
    errEl.textContent = adminLoginError(err);
    btn.disabled = false;
  }
});
