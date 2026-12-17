import { db } from "../firebase-core.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { sortByOrder } from "../common/utils.js";

export async function loadAllClasses() {
  const snap = await getDocs(collection(db, "classes"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(sortByOrder);
}

export async function loadAllGroups() {
  const snap = await getDocs(collection(db, "groups"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(sortByOrder);
}

export async function loadAllStudents() {
  const snap = await getDocs(collection(db, "students"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(sortByOrder);
}

export async function loadAllSchedules() {
  const snap = await getDocs(collection(db, "checkinSchedules"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => {
    const ao = Number(a.sortOrder ?? 0);
    const bo = Number(b.sortOrder ?? 0);
    if (ao !== bo) return ao - bo;
    const ad = `${a.date || ""} ${a.time || ""}`;
    const bd = `${b.date || ""} ${b.time || ""}`;
    return ad.localeCompare(bd);
  });
}

export async function deleteGroupAccessByGroup(groupId) {
  try {
    const accessSnap = await getDocs(collection(db, "groupAccess"));
    const batch = writeBatch(db);
    let n = 0;
    accessSnap.docs.forEach((d) => {
      if (d.data()?.groupId === groupId) {
        batch.delete(d.ref);
        n++;
      }
    });
    if (n) await batch.commit();
  } catch (err) {
    console.warn("[groupAccess] cleanup skipped", err);
  }
}

export async function nextSortOrder(items) {
  if (!items.length) return 0;
  return Math.max(...items.map((x) => Number(x.sortOrder ?? 0))) + 1;
}

export async function swapSortOrder(colName, a, b) {
  const batch = writeBatch(db);
  batch.update(doc(db, colName, a.id), { sortOrder: b.sortOrder ?? 0 });
  batch.update(doc(db, colName, b.id), { sortOrder: a.sortOrder ?? 0 });
  await batch.commit();
}

export { doc, setDoc, updateDoc, deleteDoc, collection, serverTimestamp, writeBatch, getDoc, getDocs };
