const SUBMITTED_KEY = "ftCheckinSubmitted";
const LAST_KEY = "ftLastCheckin";

function readMap() {
  try {
    const raw = sessionStorage.getItem(SUBMITTED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function markScheduleSubmitted(groupId, scheduleId, at = Date.now()) {
  if (!groupId || !scheduleId) return;
  const data = readMap();
  if (!data[groupId]) data[groupId] = {};
  data[groupId][scheduleId] = at;
  sessionStorage.setItem(SUBMITTED_KEY, JSON.stringify(data));
}

export function isScheduleSubmitted(groupId, scheduleId) {
  if (!groupId || !scheduleId) return false;
  return Boolean(readMap()[groupId]?.[scheduleId]);
}

export function saveLastCheckin(payload) {
  sessionStorage.setItem(LAST_KEY, JSON.stringify(payload));
}

export function readLastCheckin() {
  try {
    return JSON.parse(sessionStorage.getItem(LAST_KEY) || "null");
  } catch {
    return null;
  }
}
