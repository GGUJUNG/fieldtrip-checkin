import { requireAdmin } from "./auth.js";
import { mountAdminNav } from "./nav.js";
import { db } from "../firebase-core.js";
import {
  collection,
  getDocs,
  onSnapshot,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { loadAllClasses, loadAllGroups } from "./data.js";
import {
  INDEPENDENCE_EXHIBITS,
  INDEPENDENCE_MISSIONS,
  TOTAL_INDEPENDENCE_MISSIONS,
} from "../mission/independence-data.js";
import {
  EVERLAND_MISSION_LIST,
  TOTAL_EVERLAND_MISSIONS,
} from "../mission/everland-data.js";
import {
  emptyIndependenceProgress,
  exhibitStats,
  exhibitStatusText,
  normalizeIndependenceProgress,
} from "../mission/progress.js";
import {
  emptyEverlandProgress,
  normalizeEverlandProgress,
} from "../mission/everland-progress.js";
import { callFunction } from "../firebase-functions.js";
import { invalidateDocCache, loadDocCached } from "../common/doc-cache.js";
import { missionHasPhoto, prefetchPhotoUrl, resolveMissionPhotoUrl } from "../common/storage-photos.js";
import { escapeHtml, friendlyError, sortByOrder } from "../common/utils.js";
import { confirmDialog, openPhotoViewer, showToast } from "../common/ui.js";

const adminReady = requireAdmin();
const rosterReady = Promise.all([loadAllClasses(), loadAllGroups()]);

await adminReady;
mountAdminNav("/admin/missions/");

const view = document.getElementById("view");
const params = new URLSearchParams(location.search);
let selectedClassId = params.get("classId") || "";
const focusGroupId = params.get("groupId") || "";
let program = params.get("program") === "everland" ? "everland" : "independence";

let classes = [];
let groups = [];
let progressByGroup = new Map();
let everlandProgressByGroup = new Map();

function progressOf(groupId) {
  return progressByGroup.get(groupId) || emptyIndependenceProgress();
}

function everlandProgressOf(groupId) {
  return everlandProgressByGroup.get(groupId) || emptyEverlandProgress();
}

function programTabs() {
  const cls = selectedClassId ? `&classId=${encodeURIComponent(selectedClassId)}` : "";
  return `
    <div class="chip-row mission-program-tabs" style="margin-bottom:14px">
      <a class="chip ${program === "independence" ? "is-active" : ""}" href="/admin/missions/?program=independence${cls}">독립기념관</a>
      <a class="chip ${program === "everland" ? "is-active" : ""}" href="/admin/missions/?program=everland${cls}">에버랜드</a>
    </div>`;
}

function hallShort(ex) {
  const m = String(ex.hall || "").match(/(\d+)/);
  return m ? `${m[1]}관` : ex.hall;
}

function exhibitLine(ex, progress) {
  const s = exhibitStats(ex, progress);
  if (s.state === "done") return `${hallShort(ex)} 완료`;
  if (s.state === "idle") return `${hallShort(ex)} 미시작`;
  return `${hallShort(ex)} ${s.done}/${s.total}`;
}

function dayCell(done) {
  return done ? "완료" : "미완료";
}

function renderFilters() {
  const prog = program === "everland" ? "everland" : "independence";
  return `
    ${programTabs()}
    <div class="chip-row" id="classFilters" style="margin-bottom:14px">
      <button type="button" class="chip ${!selectedClassId ? "is-active" : ""}" data-class="">전체</button>
      ${classes.map((c) => `
        <button type="button" class="chip ${selectedClassId === c.id ? "is-active" : ""}" data-class="${escapeHtml(c.id)}">${escapeHtml(c.name)}</button>
      `).join("")}
    </div>`;
}

function bindClassFilters() {
  view.querySelectorAll("[data-class]").forEach((btn) => {
    btn.onclick = () => {
      selectedClassId = btn.dataset.class || "";
      const q = new URLSearchParams();
      q.set("program", program);
      if (selectedClassId) q.set("classId", selectedClassId);
      location.search = q.toString();
    };
  });
}

function renderIndependenceOverview() {
  const visibleClasses = selectedClassId
    ? classes.filter((c) => c.id === selectedClassId)
    : classes;
  view.innerHTML = `
    ${renderFilters()}
    <div id="board">
      ${visibleClasses.map((cls) => {
        const classGroups = groups.filter((g) => g.classId === cls.id).sort(sortByOrder);
        if (!classGroups.length) {
          return `<section class="class-section"><h2 class="class-section__title">${escapeHtml(cls.name)}</h2><p class="muted">등록된 조가 없습니다.</p></section>`;
        }
        return `
          <section class="class-section">
            <h2 class="class-section__title">${escapeHtml(cls.name)}</h2>
            <div class="admin-table-wrap">
              <table class="admin-table admin-table--responsive">
                <thead>
                  <tr>
                    <th>조</th>
                    <th>2관</th>
                    <th>3관</th>
                    <th>4관</th>
                    <th>5관</th>
                    <th>전체</th>
                  </tr>
                </thead>
                <tbody>
                  ${classGroups.map((g) => {
                    const prog = progressOf(g.id);
                    const n = prog.totalCompleted || 0;
                    return `
                      <tr>
                        <td data-label="조"><a href="/admin/missions/?program=independence&groupId=${encodeURIComponent(g.id)}">${escapeHtml(g.name)}</a></td>
                        ${INDEPENDENCE_EXHIBITS.map((ex) => `<td data-label="${hallShort(ex)}">${exhibitLine(ex, prog)}</td>`).join("")}
                        <td data-label="전체">${n}/${TOTAL_INDEPENDENCE_MISSIONS}</td>
                      </tr>`;
                  }).join("")}
                </tbody>
              </table>
            </div>
          </section>`;
      }).join("") || `<div class="empty-state">반이 없습니다.</div>`}
    </div>`;
  bindClassFilters();
}

function renderEverlandOverview() {
  const visibleClasses = selectedClassId
    ? classes.filter((c) => c.id === selectedClassId)
    : classes;
  view.innerHTML = `
    ${renderFilters()}
    <header class="student-head" style="margin-bottom:12px">
      <h1 class="page-title" style="font-size:1.1rem">에버랜드 미션 현황</h1>
    </header>
    <div id="board">
      ${visibleClasses.map((cls) => {
        const classGroups = groups.filter((g) => g.classId === cls.id).sort(sortByOrder);
        if (!classGroups.length) {
          return `<section class="class-section"><h2 class="class-section__title">${escapeHtml(cls.name)}</h2><p class="muted">등록된 조가 없습니다.</p></section>`;
        }
        return `
          <section class="class-section">
            <h2 class="class-section__title">${escapeHtml(cls.name)}</h2>
            <div class="admin-table-wrap">
              <table class="admin-table admin-table--responsive">
                <thead>
                  <tr>
                    <th>반</th>
                    <th>조</th>
                    <th>1일차</th>
                    <th>2일차</th>
                    <th>전체</th>
                  </tr>
                </thead>
                <tbody>
                  ${classGroups.map((g) => {
                    const prog = everlandProgressOf(g.id);
                    const ids = prog.completedMissionIds || [];
                    const d1 = ids.includes("everland-day1-meeting");
                    const d2 = ids.includes("everland-day2-meeting");
                    const n = prog.totalCompleted || 0;
                    return `
                      <tr>
                        <td data-label="반">${escapeHtml(cls.name)}</td>
                        <td data-label="조"><a href="/admin/missions/?program=everland&groupId=${encodeURIComponent(g.id)}">${escapeHtml(g.name)}</a></td>
                        <td data-label="1일차">${dayCell(d1)}</td>
                        <td data-label="2일차">${dayCell(d2)}</td>
                        <td data-label="전체">${n}/${TOTAL_EVERLAND_MISSIONS}</td>
                      </tr>`;
                  }).join("")}
                </tbody>
              </table>
            </div>
          </section>`;
      }).join("") || `<div class="empty-state">반이 없습니다.</div>`}
    </div>`;
  bindClassFilters();
}

async function loadGroupSubmissions(groupId, missionIds, cacheKey) {
  const allowed = new Set(missionIds);
  const entries = await loadDocCached(cacheKey, async () => {
    const snap = await getDocs(
      query(collection(db, "missionSubmissions"), where("groupId", "==", groupId))
    );
    const map = new Map();
    snap.docs.forEach((d) => {
      const row = { id: d.id, ...d.data() };
      if (allowed.has(row.missionId)) map.set(row.missionId, row);
    });
    return [...map.entries()];
  });
  return new Map(entries);
}

async function loadIndependenceSubmissions(groupId) {
  return loadGroupSubmissions(
    groupId,
    Object.keys(INDEPENDENCE_MISSIONS),
    `subs:indep:${groupId}`
  );
}

async function loadEverlandSubmissions(groupId) {
  return loadGroupSubmissions(
    groupId,
    EVERLAND_MISSION_LIST.map((m) => m.id),
    `subs:everland:${groupId}`
  );
}

function invalidateGroupMissionCaches(groupId) {
  invalidateDocCache(`subs:indep:${groupId}`);
  invalidateDocCache(`subs:everland:${groupId}`);
  invalidateDocCache(`missionProgress:${groupId}`);
  invalidateDocCache(`everlandProgress:${groupId}`);
}

async function renderIndependenceDetail(group) {
  const cls = classes.find((c) => c.id === group.classId);
  const prog = progressOf(group.id);
  view.innerHTML = `
    <a class="back-link" href="/admin/missions/?program=independence">← 현황 목록</a>
    <header class="student-head">
      <div class="student-head__class">${escapeHtml(cls?.name || "")} · ${escapeHtml(group.name)}</div>
      <p class="page-sub">독립기념관 미션 · ${prog.totalCompleted || 0} / ${TOTAL_INDEPENDENCE_MISSIONS}</p>
    </header>
    <div id="detailBody"></div>`;

  const body = view.querySelector("#detailBody");
  body.innerHTML = buildIndependenceDetailHtml(group, prog, new Map());
  bindPhotoButtons(body);
  bindResetButtons(body, group, INDEPENDENCE_MISSIONS);

  try {
    const submissions = await loadIndependenceSubmissions(group.id);
    body.innerHTML = buildIndependenceDetailHtml(group, prog, submissions);
    bindPhotoButtons(body);
    bindResetButtons(body, group, INDEPENDENCE_MISSIONS);
  } catch (e) {
    body.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(e))}</div></div>`;
  }
}

function buildIndependenceDetailHtml(group, prog, submissions) {
  return INDEPENDENCE_EXHIBITS.map((ex) => {
    const stats = exhibitStats(ex, prog);
    return `
      <section class="mission-exhibit-block">
        <h2 class="mission-exhibit-block__title">${escapeHtml(ex.hall)}</h2>
        <p class="muted mission-exhibit-block__sub">${escapeHtml(ex.name)} · ${escapeHtml(exhibitStatusText(stats))}</p>
        ${ex.missionIds.map((id, i) => {
          const mission = INDEPENDENCE_MISSIONS[id];
          const sub = submissions.get(id);
          const done = (prog.completedMissionIds || []).includes(id);
          const isPhoto = mission.type === "photo";
          let bodyHtml = `<p class="mission-admin-row__pending">아직 제출하지 않았습니다.</p>`;
          if (sub && mission.type === "answer") {
            bodyHtml = `<p class="mission-admin-row__answer"><strong>정답 제출:</strong> ${escapeHtml(sub.answer || "")}</p>`;
          } else if (sub && isPhoto) {
            bodyHtml = missionHasPhoto(sub)
              ? `<button type="button" class="btn btn--table" data-photo="${escapeHtml(sub.photoStoragePath)}"
                   data-mission-title="${escapeHtml(mission.title)}"
                   data-exhibit-hall="${escapeHtml(ex.hall)}">사진 보기</button>`
              : `<p class="muted">사진 경로가 없습니다.</p>`;
          } else if (done && isPhoto && submissions.size === 0) {
            bodyHtml = `<p class="muted">제출 정보를 불러오는 중...</p>`;
          }
          const statusLabel = done
            ? (isPhoto ? "사진 제출 완료" : "정답 완료")
            : "미완료";
          return `
            <div class="mission-admin-row">
              <div class="mission-admin-row__main">
                <strong>미션 ${i + 1} · ${escapeHtml(mission.title)}</strong>
                <div class="mission-admin-row__status">${statusLabel}</div>
                ${bodyHtml}
              </div>
              <button type="button" class="btn btn--danger" data-reset="${escapeHtml(id)}" ${done || sub ? "" : "disabled"}>미션 초기화</button>
            </div>`;
        }).join("")}
      </section>`;
  }).join("");
}

async function renderEverlandDetail(group) {
  const cls = classes.find((c) => c.id === group.classId);
  const prog = everlandProgressOf(group.id);
  view.innerHTML = `
    <a class="back-link" href="/admin/missions/?program=everland">← 현황 목록</a>
    <header class="student-head">
      <div class="student-head__class">${escapeHtml(cls?.name || "")} · ${escapeHtml(group.name)}</div>
      <p class="page-sub">에버랜드 미션 · ${prog.totalCompleted || 0} / ${TOTAL_EVERLAND_MISSIONS}</p>
    </header>
    <div id="detailBody"></div>`;

  const body = view.querySelector("#detailBody");
  body.innerHTML = buildEverlandDetailHtml(prog, new Map());
  bindPhotoButtons(body);
  bindResetButtons(body, group, Object.fromEntries(EVERLAND_MISSION_LIST.map((m) => [m.id, m])));

  try {
    const submissions = await loadEverlandSubmissions(group.id);
    body.innerHTML = buildEverlandDetailHtml(prog, submissions);
    bindPhotoButtons(body);
    bindResetButtons(body, group, Object.fromEntries(EVERLAND_MISSION_LIST.map((m) => [m.id, m])));
  } catch (e) {
    body.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(e))}</div></div>`;
  }
}

function buildEverlandDetailHtml(prog, submissions) {
  return EVERLAND_MISSION_LIST.map((mission) => {
    const sub = submissions.get(mission.id);
    const done = (prog.completedMissionIds || []).includes(mission.id);
    let bodyHtml = `<p class="mission-admin-row__pending">미제출</p>`;
    if (sub && missionHasPhoto(sub)) {
      bodyHtml = `<button type="button" class="btn btn--table" data-photo="${escapeHtml(sub.photoStoragePath)}"
        data-mission-title="${escapeHtml(mission.title)}"
        data-exhibit-hall="${escapeHtml(mission.dayLabel)}">사진 보기</button>`;
    } else if (done && submissions.size === 0) {
      bodyHtml = `<p class="muted">제출 정보를 불러오는 중...</p>`;
    }
    const statusLabel = done ? "제출 완료" : "미제출";
    return `
      <section class="mission-exhibit-block">
        <h2 class="mission-exhibit-block__title">${escapeHtml(mission.dayLabel)}</h2>
        <div class="mission-admin-row">
          <div class="mission-admin-row__main">
            <strong>${escapeHtml(mission.title)}</strong>
            <div class="mission-admin-row__status">${statusLabel}</div>
            ${bodyHtml}
          </div>
          <button type="button" class="btn btn--danger" data-reset="${escapeHtml(mission.id)}" ${done || sub ? "" : "disabled"}>미션 초기화</button>
        </div>
      </section>`;
  }).join("");
}

function bindPhotoButtons(body) {
  body.querySelectorAll("[data-photo]").forEach((btn) => {
    const path = btn.dataset.photo;
    btn.addEventListener("pointerenter", () => prefetchPhotoUrl(path), { passive: true });
    btn.onclick = () => {
      openPhotoViewer({
        title: "미션 사진",
        photoPath: path,
        meta: [btn.dataset.exhibitHall || "", btn.dataset.missionTitle || ""].filter(Boolean),
        loadUrl: () => resolveMissionPhotoUrl(path),
        alt: btn.dataset.missionTitle || "미션 사진",
      });
    };
  });
}

function bindResetButtons(body, group, missionMap) {
  body.querySelectorAll("[data-reset]").forEach((btn) => {
    btn.onclick = async () => {
      const missionId = btn.dataset.reset;
      const mission = missionMap[missionId];
      const ok = await confirmDialog(
        `${group.name}의 「${mission?.title || missionId}」 제출을 삭제할까요?`,
        { title: "미션 초기화", danger: true, confirmText: "초기화" }
      );
      if (!ok) return;
      btn.disabled = true;
      try {
        await callFunction("resetMission", { groupId: group.id, missionId });
        invalidateGroupMissionCaches(group.id);
        showToast("미션을 초기화했습니다.", "ok");
        if (program === "everland") await renderEverlandDetail(group);
        else await renderIndependenceDetail(group);
      } catch (e) {
        showToast(friendlyError(e), "error");
        btn.disabled = false;
      }
    };
  });
}

async function init() {
  view.innerHTML = `<div class="loading-state">정보를 불러오는 중...</div>`;
  if (params.get("classId")) selectedClassId = params.get("classId");
  try {
    [classes, groups] = await rosterReady;
    classes = classes.filter((c) => c.isActive !== false).sort(sortByOrder);
    groups = groups.sort(sortByOrder);
  } catch (e) {
    view.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(e))}</div></div>`;
    return;
  }

  onSnapshot(
    collection(db, "missionProgress"),
    (snap) => {
      progressByGroup = new Map();
      snap.docs.forEach((d) => {
        progressByGroup.set(d.id, normalizeIndependenceProgress({ id: d.id, ...d.data() }));
      });
      paint();
    },
    (err) => {
      console.warn(err);
      paint();
    }
  );

  onSnapshot(
    collection(db, "everlandProgress"),
    (snap) => {
      everlandProgressByGroup = new Map();
      snap.docs.forEach((d) => {
        everlandProgressByGroup.set(d.id, normalizeEverlandProgress({ id: d.id, ...d.data() }));
      });
      paint();
    },
    (err) => {
      console.warn(err);
      paint();
    }
  );
}

async function paint() {
  program = params.get("program") === "everland" ? "everland" : "independence";

  if (focusGroupId) {
    const group = groups.find((g) => g.id === focusGroupId);
    if (!group) {
      view.innerHTML = `
        <a class="back-link" href="/admin/missions/?program=${program}">← 현황 목록</a>
        <div class="empty-state card"><div class="empty-state__title">조를 찾을 수 없습니다</div></div>`;
      return;
    }
    if (program === "everland") await renderEverlandDetail(group);
    else await renderIndependenceDetail(group);
    return;
  }
  if (program === "everland") renderEverlandOverview();
  else renderIndependenceOverview();
}

init();
