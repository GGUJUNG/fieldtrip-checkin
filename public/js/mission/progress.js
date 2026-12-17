import { db } from "../firebase-core.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  ALL_INDEPENDENCE_MISSION_IDS,
  INDEPENDENCE_EXHIBITS,
  TOTAL_INDEPENDENCE_MISSIONS,
} from "./independence-data.js";
import {
  loadDocCached,
  loadDocStale,
  peekDocCache,
  setDocCache,
} from "../common/doc-cache.js";
import { warmEverlandProgress } from "./everland-progress.js";

const cacheKey = (groupId) => `missionProgress:${groupId}`;

export function emptyIndependenceProgress() {
  return {
    completedMissionIds: [],
    completedExhibitIds: [],
    totalCompleted: 0,
    allCompletedAt: null,
  };
}

function knownCompleted(ids) {
  const set = new Set(Array.isArray(ids) ? ids : []);
  return ALL_INDEPENDENCE_MISSION_IDS.filter((id) => set.has(id));
}

export function normalizeIndependenceProgress(data = {}) {
  const completedMissionIds = knownCompleted(data.completedMissionIds);
  const completedExhibitIds = INDEPENDENCE_EXHIBITS
    .filter((ex) => ex.missionIds.every((id) => completedMissionIds.includes(id)))
    .map((ex) => ex.id);
  return {
    completedMissionIds,
    completedExhibitIds,
    totalCompleted: completedMissionIds.length,
    allCompletedAt: data.allCompletedAt || null,
    classId: data.classId || "",
    groupId: data.groupId || "",
  };
}

export function peekIndependenceProgress(groupId) {
  if (!groupId) return emptyIndependenceProgress();
  const hit = peekDocCache(cacheKey(groupId));
  return hit !== undefined ? hit : null;
}

async function fetchIndependenceProgress(groupId) {
  const snap = await getDoc(doc(db, "missionProgress", groupId));
  if (!snap.exists()) return emptyIndependenceProgress();
  return normalizeIndependenceProgress({ id: snap.id, ...snap.data() });
}

export async function loadIndependenceProgress(groupId, { revalidate = true } = {}) {
  if (!groupId) return emptyIndependenceProgress();
  if (!revalidate) {
    return loadDocCached(cacheKey(groupId), () => fetchIndependenceProgress(groupId));
  }
  return loadDocStale(
    cacheKey(groupId),
    () => fetchIndependenceProgress(groupId)
  );
}

export function patchIndependenceProgress(groupId, partial = {}) {
  const base = peekIndependenceProgress(groupId) || emptyIndependenceProgress();
  const next = normalizeIndependenceProgress({ ...base, ...partial, groupId });
  setDocCache(cacheKey(groupId), next);
  return next;
}

export function warmIndependenceProgress(groupId) {
  if (!groupId) return;
  loadIndependenceProgress(groupId).catch(() => {});
}

export function exhibitStats(exhibit, progress) {
  const done = exhibit.missionIds.filter((id) =>
    (progress.completedMissionIds || []).includes(id)
  ).length;
  const total = exhibit.missionIds.length;
  let state = "idle";
  if (done <= 0) state = "idle";
  else if (done >= total) state = "done";
  else state = "active";
  return { done, total, state };
}

export function exhibitStatusText(stats) {
  if (stats.state === "idle") return "진행 전";
  if (stats.state === "done") return "완료";
  return `진행 중 · ${stats.done}/${stats.total}`;
}

export function overallStatusText(progress) {
  const n = progress.totalCompleted || 0;
  if (n <= 0) return "진행 전";
  if (n >= TOTAL_INDEPENDENCE_MISSIONS) return "모두 완료";
  return `${n} / ${TOTAL_INDEPENDENCE_MISSIONS} 진행 중`;
}

export function warmMissionProgress(groupId) {
  warmIndependenceProgress(groupId);
  warmEverlandProgress(groupId);
}

export { TOTAL_INDEPENDENCE_MISSIONS };
