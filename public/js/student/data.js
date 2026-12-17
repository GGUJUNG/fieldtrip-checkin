import { db } from "../firebase-core.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  sortByOrder,
  normalizeSchedule,
} from "../common/utils.js";
import { enableFastNav } from "../common/fast-nav.js";

enableFastNav();

const CACHE_KEY = "ftRoster.v2";
const CACHE_TTL_MS = 30 * 60 * 1000;
const inflight = new Map();

function once(key, fn) {
  if (!inflight.has(key)) {
    inflight.set(
      key,
      fn().finally(() => inflight.delete(key))
    );
  }
  return inflight.get(key);
}

function scheduleIdle(fn) {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => fn(), { timeout: 2500 });
  } else {
    setTimeout(fn, 200);
  }
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY) || localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeCache(partial) {
  const next = { ...readCache(), ...partial, at: Date.now() };
  const raw = JSON.stringify(next);
  try {
    sessionStorage.setItem(CACHE_KEY, raw);
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(CACHE_KEY, raw);
  } catch {
    /* ignore */
  }
  return next;
}

function isFresh(cache = readCache()) {
  return Boolean(cache.at) && Date.now() - cache.at < CACHE_TTL_MS;
}

function mapDocs(snap) {
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function serializeSchedule(s) {
  return {
    id: s.id,
    name: s.name || "",
    date: s.date || "",
    time: s.time || "",
    description: s.description || "",
    sortOrder: s.sortOrder ?? 0,
    isActive: s.isActive,
    openTime: s.openTime || "",
    closeTime: s.closeTime || "",
    openAt: s.openAt?.getTime?.() ?? null,
    closeAt: s.closeAt?.getTime?.() ?? null,
    at: s.at?.getTime?.() ?? null,
  };
}

function reviveSchedule(s) {
  return {
    ...s,
    openAt: s.openAt ? new Date(s.openAt) : null,
    closeAt: s.closeAt ? new Date(s.closeAt) : null,
    at: s.at ? new Date(s.at) : null,
  };
}

function activeClassesFrom(list) {
  return (list || []).filter((c) => c.isActive !== false).sort(sortByOrder);
}

export function readStudentParams() {
  const p = new URLSearchParams(location.search);
  return {
    classId: (p.get("classId") || "").trim(),
    groupId: (p.get("groupId") || "").trim(),
    scheduleId: (p.get("scheduleId") || "").trim(),
  };
}

export function peekClasses() {
  const list = readCache().classes;
  return Array.isArray(list) ? activeClassesFrom(list) : null;
}

export function peekClass(classId) {
  return (peekClasses() || []).find((c) => c.id === classId) || null;
}

export function peekGroupsForClass(classId) {
  const list = readCache().groups;
  if (!Array.isArray(list)) return null;
  return list.filter((g) => g.classId === classId).sort(sortByOrder);
}

export function peekStudents() {
  const list = readCache().students;
  return Array.isArray(list) ? list : null;
}

export function peekSchedules() {
  const list = readCache().schedules;
  if (!Array.isArray(list)) return null;
  return list.map(reviveSchedule).filter((s) => s.isActive !== false);
}

export function peekGroupContext(classId, groupId) {
  const cache = readCache();
  const cls = (cache.classes || []).find((c) => c.id === classId && c.isActive !== false);
  const group = (cache.groups || []).find((g) => g.id === groupId);
  if (!cls || !group || group.classId !== cls.id) return null;
  const students = (cache.students || [])
    .filter((s) => s.groupId === groupId)
    .sort(sortByOrder);
  return { ok: true, cls, group, students };
}

export function peekSchedule(scheduleId) {
  const list = peekSchedules();
  if (!list) return null;
  return list.find((s) => s.id === scheduleId) || null;
}

export async function loadClass(classId) {
  if (!classId) return null;
  const cached = (readCache().classes || []).find((c) => c.id === classId);
  if (cached && cached.isActive !== false) return cached;
  const snap = await getDoc(doc(db, "classes", classId));
  if (!snap.exists()) return null;
  const row = { id: snap.id, ...snap.data() };
  if (row.isActive === false) return null;
  return row;
}

export async function loadGroup(groupId) {
  if (!groupId) return null;
  const cached = (readCache().groups || []).find((g) => g.id === groupId);
  if (cached) return cached;
  const snap = await getDoc(doc(db, "groups", groupId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export async function loadActiveClasses() {
  return once("classes", async () => {
    let fromIndexedDb = false;
    let classes = [];
    try {
      const cached = await getDocsFromCache(collection(db, "classes"));
      if (!cached.empty) {
        classes = activeClassesFrom(mapDocs(cached));
        fromIndexedDb = true;
      }
    } catch {
      /* no cache */
    }
    if (!fromIndexedDb) {
      const snap = await getDocs(collection(db, "classes"));
      classes = activeClassesFrom(mapDocs(snap));
      writeCache({ classes });
      return classes;
    }
    writeCache({ classes });
    getDocsFromServer(collection(db, "classes"))
      .then((snap) => writeCache({ classes: activeClassesFrom(mapDocs(snap)) }))
      .catch(() => {});
    return classes;
  });
}

export async function loadAllGroups() {
  return once("groups", async () => {
    try {
      const cached = await getDocsFromCache(collection(db, "groups"));
      if (!cached.empty) {
        const groups = mapDocs(cached).sort(sortByOrder);
        writeCache({ groups });
        getDocsFromServer(collection(db, "groups"))
          .then((snap) => writeCache({ groups: mapDocs(snap).sort(sortByOrder) }))
          .catch(() => {});
        return groups;
      }
    } catch {
      /* fall through */
    }
    const snap = await getDocs(collection(db, "groups"));
    const groups = mapDocs(snap).sort(sortByOrder);
    writeCache({ groups });
    return groups;
  });
}

export async function loadGroupsForClass(classId) {
  const cached = peekGroupsForClass(classId);
  if (cached && cached.length && isFresh()) return cached;
  if (cached && cached.length) {
    // Stale cache is fine for first paint; refresh in background.
    once(`groups:${classId}`, async () => {
      const snap = await getDocs(query(collection(db, "groups"), where("classId", "==", classId)));
      const groups = mapDocs(snap).sort(sortByOrder);
      const all = readCache().groups || [];
      writeCache({ groups: [...all.filter((g) => g.classId !== classId), ...groups].sort(sortByOrder) });
      return groups;
    }).catch(() => {});
    return cached;
  }
  try {
    const snap = await getDocs(query(collection(db, "groups"), where("classId", "==", classId)));
    const groups = mapDocs(snap).sort(sortByOrder);
    const all = readCache().groups || [];
    writeCache({ groups: [...all.filter((g) => g.classId !== classId), ...groups].sort(sortByOrder) });
    return groups;
  } catch {
    const all = await loadAllGroups();
    return all.filter((g) => g.classId === classId).sort(sortByOrder);
  }
}

export async function loadAllStudents() {
  return once("students", async () => {
    try {
      const cached = await getDocsFromCache(collection(db, "students"));
      if (!cached.empty) {
        const students = mapDocs(cached).sort(sortByOrder);
        writeCache({ students });
        getDocsFromServer(collection(db, "students"))
          .then((snap) => writeCache({ students: mapDocs(snap).sort(sortByOrder) }))
          .catch(() => {});
        return students;
      }
    } catch {
      /* fall through */
    }
    const snap = await getDocs(collection(db, "students"));
    const students = mapDocs(snap).sort(sortByOrder);
    writeCache({ students });
    return students;
  });
}

export async function loadStudentsForGroup(groupId) {
  const cached = peekStudents();
  if (cached) {
    return cached.filter((s) => s.groupId === groupId).sort(sortByOrder);
  }
  try {
    const snap = await getDocs(query(collection(db, "students"), where("groupId", "==", groupId)));
    return mapDocs(snap).sort(sortByOrder);
  } catch {
    const all = await loadAllStudents();
    return all.filter((s) => s.groupId === groupId);
  }
}

export async function loadStudentsForGroups(groupIds) {
  const ids = [...new Set((groupIds || []).filter(Boolean))];
  if (!ids.length) return [];
  const cached = peekStudents();
  if (cached && isFresh()) {
    const set = new Set(ids);
    return cached.filter((s) => set.has(s.groupId)).sort(sortByOrder);
  }
  if (cached?.length) {
    const set = new Set(ids);
    return cached.filter((s) => set.has(s.groupId)).sort(sortByOrder);
  }
  const chunks = [];
  for (let i = 0; i < ids.length; i += 10) chunks.push(ids.slice(i, i + 10));
  try {
    const snaps = await Promise.all(
      chunks.map((chunk) =>
        getDocs(query(collection(db, "students"), where("groupId", "in", chunk)))
      )
    );
    const students = snaps.flatMap(mapDocs).sort(sortByOrder);
    const all = readCache().students || [];
    const byId = new Map(all.map((s) => [s.id, s]));
    students.forEach((s) => byId.set(s.id, s));
    writeCache({ students: [...byId.values()].sort(sortByOrder) });
    return students;
  } catch {
    return loadAllStudents().then((all) => {
      const set = new Set(ids);
      return all.filter((s) => set.has(s.groupId));
    });
  }
}

export async function loadActiveSchedules() {
  return once("schedules", async () => {
    try {
      const cached = await getDocsFromCache(collection(db, "checkinSchedules"));
      if (!cached.empty) {
        const schedules = mapDocs(cached)
          .map((s) => normalizeSchedule(s))
          .filter((s) => s.isActive !== false)
          .sort((a, b) => {
            const ao = Number(a.sortOrder ?? 0);
            const bo = Number(b.sortOrder ?? 0);
            if (ao !== bo) return ao - bo;
            return (a.at?.getTime?.() || 0) - (b.at?.getTime?.() || 0);
          });
        writeCache({ schedules: schedules.map(serializeSchedule) });
        getDocsFromServer(collection(db, "checkinSchedules"))
          .then((snap) => {
            const fresh = mapDocs(snap)
              .map((s) => normalizeSchedule(s))
              .filter((s) => s.isActive !== false);
            writeCache({ schedules: fresh.map(serializeSchedule) });
          })
          .catch(() => {});
        return schedules;
      }
    } catch {
      /* fall through */
    }
    const snap = await getDocs(collection(db, "checkinSchedules"));
    const schedules = mapDocs(snap)
      .map((s) => normalizeSchedule(s))
      .filter((s) => s.isActive !== false)
      .sort((a, b) => {
        const ao = Number(a.sortOrder ?? 0);
        const bo = Number(b.sortOrder ?? 0);
        if (ao !== bo) return ao - bo;
        return (a.at?.getTime?.() || 0) - (b.at?.getTime?.() || 0);
      });
    writeCache({ schedules: schedules.map(serializeSchedule) });
    return schedules;
  });
}

export async function loadSchedule(scheduleId) {
  if (!scheduleId) return null;
  const cached = peekSchedule(scheduleId);
  if (cached) return cached;
  const snap = await getDoc(doc(db, "checkinSchedules", scheduleId));
  if (!snap.exists()) return null;
  const s = normalizeSchedule({ id: snap.id, ...snap.data() });
  if (s.isActive === false) return null;
  return s;
}

export function studentNamesLine(students) {
  return (students || []).map((s) => s.name).filter(Boolean).join(" · ");
}

export async function loadGroupContext(classId, groupId) {
  const peeked = peekGroupContext(classId, groupId);
  if (peeked?.ok) return peeked;
  const [cls, group, students] = await Promise.all([
    loadClass(classId),
    loadGroup(groupId),
    loadStudentsForGroup(groupId),
  ]);
  if (!cls || !group || group.classId !== cls.id) {
    return { ok: false, cls, group, students: [] };
  }
  return { ok: true, cls, group, students };
}

/** After home paints: warm groups first, then students. Schedules wait for check-in. */
export function warmRoster() {
  scheduleIdle(() => {
    loadAllGroups()
      .then(() => scheduleIdle(() => loadAllStudents().catch(() => {})))
      .catch(() => {});
  });
}

export function warmSchedules() {
  scheduleIdle(() => {
    loadActiveSchedules().catch(() => {});
  });
}
