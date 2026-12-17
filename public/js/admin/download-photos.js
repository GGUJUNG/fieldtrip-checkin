import { callFunction } from "../firebase-functions.js";
import { showToast } from "../common/ui.js";

function openProgressModal() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="photoDlTitle">
      <div class="modal__head" id="photoDlTitle">사진 전체 다운로드</div>
      <div class="modal__body">
        <p class="modal-msg" id="photoDlMsg" style="margin:0 0 10px">서버에서 ZIP 파일을 만드는 중...</p>
        <div class="photo-dl-bar" aria-hidden="true"><span id="photoDlFill" style="width:35%"></span></div>
        <p class="muted" id="photoDlCount" style="margin:8px 0 0;font-size:0.88rem">사진이 많으면 몇 분 걸릴 수 있습니다. 창을 닫지 마세요.</p>
      </div>
      <div class="modal__foot">
        <button type="button" class="btn btn--ghost" id="photoDlCancel" disabled>닫기</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const msg = overlay.querySelector("#photoDlMsg");
  const fill = overlay.querySelector("#photoDlFill");
  const count = overlay.querySelector("#photoDlCount");
  const cancel = overlay.querySelector("#photoDlCancel");
  let closed = false;
  const pulse = setInterval(() => {
    if (closed) return;
    const w = 25 + Math.round(Math.random() * 50);
    fill.style.width = `${w}%`;
  }, 900);
  const api = {
    set(text, detail = "") {
      if (closed) return;
      msg.textContent = text;
      if (detail) count.textContent = detail;
    },
    done(text) {
      if (closed) return;
      clearInterval(pulse);
      msg.textContent = text;
      fill.style.width = "100%";
      cancel.disabled = false;
      cancel.textContent = "닫기";
    },
    fail(text) {
      if (closed) return;
      clearInterval(pulse);
      msg.textContent = text;
      cancel.disabled = false;
      cancel.textContent = "닫기";
    },
    close() {
      closed = true;
      clearInterval(pulse);
      overlay.remove();
    },
  };
  cancel.onclick = () => api.close();
  return api;
}

function startBrowserDownload(url, fileName) {
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "photos.zip";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Ask Cloud Function to zip Storage photos, then download via signed URL (no CORS fetch).
 */
export async function downloadAllStoragePhotos() {
  const progress = openProgressModal();
  try {
    progress.set("서버에서 사진을 모으는 중...", "사진이 많으면 최대 9분까지 걸릴 수 있습니다.");
    const { data } = await callFunction("createPhotoArchive", {}, { timeout: 540_000 });
    if (!data?.downloadUrl) {
      progress.fail("다운로드 주소를 받지 못했습니다.");
      showToast("사진 다운로드에 실패했습니다.", "error");
      return;
    }
    startBrowserDownload(data.downloadUrl, data.fileName || "photos.zip");
    progress.done(
      `${data.photoCount || 0}장을 ZIP으로 준비했습니다. 다운로드가 시작되지 않으면 팝업 차단을 확인해 주세요.`
    );
    showToast("사진 ZIP 다운로드를 시작합니다.", "ok");
  } catch (err) {
    console.error("[photo-download]", err);
    const code = err?.code || err?.message || "";
    if (String(code).includes("no-photos") || String(code).includes("not-found")) {
      progress.fail("다운로드할 사진이 없습니다.");
      showToast("Storage에 사진이 없습니다.", "info");
      return;
    }
    if (String(code).includes("deadline-exceeded")) {
      progress.fail("시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.");
      showToast("다운로드 시간이 초과되었습니다.", "error");
      return;
    }
    progress.fail("사진 다운로드에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    showToast("사진 다운로드에 실패했습니다.", "error");
  }
}

export function bindDownloadAllPhotosButton(button) {
  if (!button) return;
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = "준비 중...";
    try {
      await downloadAllStoragePhotos();
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}
