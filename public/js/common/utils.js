export function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "-";
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${formatTime(d)}`;
}

export function formatKoreanDateTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.getMonth() + 1}/${d.getDate()} ${formatTime(d)}`;
}

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.toDate === "function") return value.toDate();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function statusMeta(status) {
  const map = {
    normal: { key: "normal", label: "모두 괜찮아요", short: "정상", emoji: "🟢", tone: "ok" },
    caution: { key: "caution", label: "확인이 필요해요", short: "확인 필요", emoji: "🟡", tone: "warn" },
    help: { key: "help", label: "선생님 도움이 필요해요", short: "도움 필요", emoji: "🔴", tone: "danger" },
    missing: { key: "missing", label: "미제출", short: "미제출", emoji: "⚪", tone: "muted" },
  };
  return map[status] || map.missing;
}

export function friendlyError(err) {
  const code = err?.code || "";
  const msg = String(err?.message || "");
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-email") {
    return "비밀번호가 올바르지 않습니다.";
  }
  if (code === "auth/too-many-requests") return "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.";
  if (code === "auth/network-request-failed" || msg.includes("network")) {
    return "인터넷 연결을 확인해 주세요.";
  }
  if (code === "permission-denied" || code === "storage/unauthorized") {
    return "권한이 없습니다. 관리자에게 문의해 주세요.";
  }
  if (code === "storage/canceled") return "업로드가 취소되었습니다.";
  if (code === "storage/retry-limit-exceeded") return "사진 업로드에 실패했습니다. 네트워크를 확인해 주세요.";
  if (code === "unavailable") return "서버에 잠시 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.";
  if (String(code).startsWith("functions/")) {
    if (code === "functions/invalid-argument") return "입력 내용을 확인해 주세요.";
    if (code === "functions/not-found") return "조 또는 미션 정보를 찾을 수 없습니다.";
    if (code === "functions/unauthenticated" || code === "functions/permission-denied") {
      return "권한이 없습니다. 관리자에게 문의해 주세요.";
    }
    return "처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.";
  }
  return "처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.";
}

export function qs(sel, root = document) {
  return root.querySelector(sel);
}

export function qsa(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

export function checkinDocId(scheduleId, groupId) {
  return `${scheduleId}_${groupId}`;
}

/** Parse "YYYY-MM-DD" + "HH:mm" in local time */
export function combineDateTime(dateStr, timeStr) {
  const [y, m, d] = String(dateStr || "").split("-").map(Number);
  const [hh, mm] = String(timeStr || "00:00").split(":").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

export function isWithinWindow(now, openAt, closeAt) {
  const t = now.getTime();
  const open = toDate(openAt)?.getTime();
  const close = toDate(closeAt)?.getTime();
  if (open == null || close == null) return false;
  return t >= open && t <= close;
}

/**
 * Resize/compress image in browser. Returns Blob (jpeg).
 */
export async function compressImageFile(file, { maxSide = 1280, quality = 0.65 } = {}) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // Fallback for environments where createImageBitmap fails
    bitmap = await loadImageBitmapFallback(file);
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("compress-failed"))),
      "image/jpeg",
      quality
    );
  });
  return blob;
}

function loadImageBitmapFallback(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image-load-failed"));
    };
    img.src = url;
  });
}

export function sortByOrder(a, b) {
  const ao = Number(a.sortOrder ?? 0);
  const bo = Number(b.sortOrder ?? 0);
  if (ao !== bo) return ao - bo;
  return String(a.name || "").localeCompare(String(b.name || ""), "ko");
}

export function normalizeSchedule(s) {
  const openAt = toDate(s.openAt) || combineDateTime(s.date, s.openTime || s.time);
  const closeAt = toDate(s.closeAt) || combineDateTime(s.date, s.closeTime || s.time);
  const at = toDate(s.at) || combineDateTime(s.date, s.time);
  return { ...s, openAt, closeAt, at };
}

/** upcoming | open | closed */
export function schedulePhase(s, now = new Date()) {
  const t = now.getTime();
  const open = toDate(s.openAt)?.getTime();
  const close = toDate(s.closeAt)?.getTime();
  if (open != null && t < open) return "upcoming";
  if (close != null && t > close) return "closed";
  return "open";
}

export function circledNumber(n) {
  if (n >= 1 && n <= 20) return String.fromCharCode(0x245f + n);
  return String(n);
}

export function queryString(params) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) q.set(k, v);
  });
  const s = q.toString();
  return s ? `?${s}` : "";
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
