import { escapeHtml } from "./utils.js";

function photoViewerLog(extra = {}) {
  import("../firebase-auth.js")
    .then(({ auth }) => {
      console.error("[photo-viewer]", {
        path: extra.path ?? null,
        uid: auth.currentUser?.uid ?? null,
        authReady: Boolean(auth.currentUser),
        errorCode: extra.errorCode ?? "unknown",
      });
    })
    .catch(() => {
      console.error("[photo-viewer]", {
        path: extra.path ?? null,
        uid: null,
        authReady: false,
        errorCode: extra.errorCode ?? "unknown",
      });
    });
}

export { enableFastNav } from "./fast-nav.js";

export function showToast(message, type = "info") {
  let host = document.getElementById("toast-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "toast-host";
    host.className = "toast-host";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  el.className = `toast toast--${type}`;
  el.textContent = message;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.remove(), 250);
  }, 2800);
}

export function openModal({ title, bodyHtml, confirmText = "확인", cancelText = "취소", danger = false }) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    const cancelBtn = cancelText
      ? `<button type="button" class="btn btn--ghost" data-act="cancel">${escapeHtml(cancelText)}</button>`
      : "";
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal__head">${escapeHtml(title)}</div>
        <div class="modal__body">${bodyHtml}</div>
        <div class="modal__foot">
          ${cancelBtn}
          <button type="button" class="btn ${danger ? "btn--danger" : "btn--primary"}" data-act="ok">${escapeHtml(confirmText)}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = (val) => {
      overlay.remove();
      resolve(val);
    };
    overlay.querySelector('[data-act="cancel"]')?.addEventListener("click", () => close(null));
    overlay.querySelector('[data-act="ok"]').onclick = () => {
      const form = overlay.querySelector("form");
      if (form && !form.reportValidity()) return;
      const data = {};
      overlay.querySelectorAll("[name]").forEach((inp) => {
        data[inp.name] = inp.value;
      });
      close(data);
    };
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close(null);
    });
  });
}

export function confirmDialog(message, { title = "확인", danger = false, confirmText = "확인" } = {}) {
  return openModal({
    title,
    bodyHtml: `<p class="modal-msg">${escapeHtml(message)}</p>`,
    confirmText,
    danger,
  }).then((v) => v !== null);
}

export function setLoading(el, text = "정보를 불러오는 중...") {
  if (!el) return;
  el.innerHTML = `<div class="loading-state" role="status">${escapeHtml(text)}</div>`;
}

export function setEmpty(el, title, hint = "", actionHtml = "") {
  if (!el) return;
  el.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__title">${escapeHtml(title)}</div>
      ${hint ? `<p class="empty-state__hint">${escapeHtml(hint)}</p>` : ""}
      ${actionHtml}
    </div>`;
}

export function lightbox(url, alt = "사진") {
  openPhotoViewer({
    title: alt,
    meta: [],
    loadUrl: () => Promise.resolve(url),
    alt,
  });
}

/**
 * Admin photo viewer — modal with metadata, loading state, and responsive image.
 * @param {{ title?: string, meta?: string[], photoPath?: string, loadUrl: () => Promise<string|null>, alt?: string }} opts
 */
export function openPhotoViewer({ title = "사진", meta = [], photoPath = "", loadUrl, alt = "" }) {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay photo-viewer-overlay";
  const metaHtml = meta.length
    ? `<div class="photo-viewer__meta">${meta.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}</div>`
    : "";
  overlay.innerHTML = `
    <div class="modal photo-viewer" role="dialog" aria-modal="true">
      <div class="modal__head">${escapeHtml(title)}</div>
      <div class="modal__body">
        ${metaHtml}
        <div class="photo-viewer__frame">
          <div class="photo-viewer__status">사진을 불러오는 중...</div>
        </div>
      </div>
      <div class="modal__foot">
        <button type="button" class="btn btn--primary" data-close>닫기</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const frame = overlay.querySelector(".photo-viewer__frame");
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  };
  overlay.querySelector("[data-close]").onclick = close;
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);

  (async () => {
    try {
      const url = await loadUrl();
      if (!url) {
        frame.innerHTML = `<p class="photo-viewer__status photo-viewer__status--error">사진을 불러올 수 없습니다.<br>관리자 권한 또는 Storage 설정을 확인해 주세요.</p>`;
        return;
      }
      frame.innerHTML = "";
      const img = document.createElement("img");
      img.className = "photo-viewer__img";
      img.alt = alt || title;
      img.addEventListener("error", () => {
        photoViewerLog({ path: photoPath || meta.join(" / ") || null, errorCode: "image-load-failed" });
        frame.innerHTML = `<p class="photo-viewer__status photo-viewer__status--error">사진을 불러올 수 없습니다.<br>관리자 권한 또는 Storage 설정을 확인해 주세요.</p>`;
      });
      img.src = url;
      frame.appendChild(img);
    } catch (err) {
      photoViewerLog({
        path: photoPath || meta.join(" / ") || null,
        errorCode: err?.code || err?.message || "unknown",
      });
      frame.innerHTML = `<p class="photo-viewer__status photo-viewer__status--error">사진을 불러올 수 없습니다.<br>관리자 권한 또는 Storage 설정을 확인해 주세요.</p>`;
    }
  })();
}
