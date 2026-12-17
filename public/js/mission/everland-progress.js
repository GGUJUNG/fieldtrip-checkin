import { db } from "../firebase-core.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  EVERLAND_MISSION_LIST,
  TOTAL_EVERLAND_MISSIONS,
} from "./everland-data.js";
import {
  loadDocCached,
  loadDocStale,
  peekDocCache,
  setDocCache,
} from "../common/doc-cache.js";

const cacheKey = (groupId) => `everlandProgress:${groupId}`;

export function emptyEverlandProgress() {
  return {
    completedMissionIds: [],
    totalCompleted: 0,
    allCompletedAt: null,
  };
}

function knownCompleted(ids) {
  const set = new Set(Array.isArray(ids) ? ids : []);
  return EVERLAND_MISSION_LIST.map((m) => m.id).filter((id) => set.has(id));
}

export function normalizeEverlandProgress(data = {}) {
  const completedMissionIds = knownCompleted(data.completedMissionIds);
  return {
    completedMissionIds,
    totalCompleted: completedMissionIds.length,
    allCompletedAt: data.allCompletedAt || null,
    classId: data.classId || "",
    groupId: data.groupId || "",
    programId: "everland",
  };
}

export function peekEverlandProgress(groupId) {
  if (!groupId) return emptyEverlandProgress();
  const hit = peekDocCache(cacheKey(groupId));
  return hit !== undefined ? hit : null;
}

async function fetchEverlandProgress(groupId) {
  const snap = await getDoc(doc(db, "everlandProgress", groupId));
  if (!snap.exists()) return emptyEverlandProgress();
  return normalizeEverlandProgress({ id: snap.id, ...snap.data() });
}

export async function loadEverlandProgress(groupId, { revalidate = true } = {}) {
  if (!groupId) return emptyEverlandProgress();
  if (!revalidate) {
    return loadDocCached(cacheKey(groupId), () => fetchEverlandProgress(groupId));
  }
  return loadDocStale(cacheKey(groupId), () => fetchEverlandProgress(groupId));
}

export function patchEverlandProgress(groupId, partial = {}) {
  const base = peekEverlandProgress(groupId) || emptyEverlandProgress();
  const next = normalizeEverlandProgress({ ...base, ...partial, groupId });
  setDocCache(cacheKey(groupId), next);
  return next;
}

export function warmEverlandProgress(groupId) {
  if (!groupId) return;
  loadEverlandProgress(groupId).catch(() => {});
}

export function everlandStatusText(progress) {
  const n = progress?.totalCompleted || 0;
  if (n <= 0) return "진행 전";
  if (n >= TOTAL_EVERLAND_MISSIONS) return "모두 완료";
  return `${n} / ${TOTAL_EVERLAND_MISSIONS} 완료`;
}

export function everlandMissionDone(progress, missionId) {
  return (progress?.completedMissionIds || []).includes(missionId);
}

export { TOTAL_EVERLAND_MISSIONS };
