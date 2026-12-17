import { storage } from "../firebase-storage.js";
import { auth, authReady } from "../firebase-auth.js";
import { isAdminUser } from "../admin/auth.js";
import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

/** Canonical Storage object path for a check-in document */
export function checkinPhotoPath(checkinId) {
  return `checkin-photos/${checkinId}.jpg`;
}

const urlCache = new Map();
const urlInflight = new Map();

function isHttpUrl(value) {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

function isCheckinStoragePath(value) {
  return typeof value === "string" && value.startsWith("checkin-photos/");
}

function isMissionStoragePath(value) {
  return typeof value === "string" && value.startsWith("mission-photos/");
}

function normalizeStoragePath(path) {
  if (!path || typeof path !== "string") return null;
  const trimmed = path.trim().replace(/^\/+/, "");
  if (trimmed.startsWith("mission-photos/mission-photos/")) {
    return trimmed.replace(/^mission-photos\//, "");
  }
  return trimmed;
}

function cacheUrl(path, url) {
  if (path && url) urlCache.set(path, url);
}

function logPhotoError(scope, err, extra = {}) {
  console.error(`[${scope}]`, {
    path: extra.path ?? null,
    uid: auth.currentUser?.uid ?? null,
    authReady: Boolean(auth.currentUser),
    errorCode: err?.code || err?.message || "unknown",
  });
}

/**
 * Wait for Firebase Auth + adminUsers role + admin custom claim before Storage reads.
 */
async function ensureAdminStorageAccess() {
  await authReady();
  let user = auth.currentUser;
  if (!user) {
    user = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        unsub();
        reject(Object.assign(new Error("auth-timeout"), { code: "storage/unauthorized" }));
      }, 8000);
      const unsub = onAuthStateChanged(auth, (u) => {
        clearTimeout(timeout);
        unsub();
        if (u) resolve(u);
        else reject(Object.assign(new Error("storage/unauthorized"), { code: "storage/unauthorized" }));
      });
    });
  }
  const adminOk = await isAdminUser(user);
  if (!adminOk) {
    throw Object.assign(new Error("not-admin"), { code: "storage/unauthorized" });
  }
  const token = await user.getIdTokenResult();
  if (!token.claims?.admin) {
    const { syncAdminClaim } = await import("../admin/auth.js");
    await syncAdminClaim(user);
  }
  return user;
}

async function cachedDownloadURL(path) {
  const normalized = normalizeStoragePath(path);
  if (!normalized) return null;
  const hit = urlCache.get(normalized);
  if (hit) return hit;
  if (!urlInflight.has(normalized)) {
    urlInflight.set(
      normalized,
      getDownloadURL(ref(storage, normalized))
        .then((url) => {
          cacheUrl(normalized, url);
          return url;
        })
        .finally(() => urlInflight.delete(normalized))
    );
  }
  return urlInflight.get(normalized);
}

/** Admin read via getDownloadURL (img-friendly; avoids getBytes CORS issues). */
async function resolveAdminPhotoUrl(path) {
  const normalized = normalizeStoragePath(path);
  if (!normalized) return null;
  await ensureAdminStorageAccess();
  try {
    return await cachedDownloadURL(normalized);
  } catch (err) {
    logPhotoError("storage", err, { path: normalized });
    throw err;
  }
}

/**
 * Resolve Storage path from a check-in record.
 */
export function resolvePhotoPath(checkin) {
  if (!checkin) return null;
  if (isCheckinStoragePath(checkin.photoPath)) return checkin.photoPath;
  if (isCheckinStoragePath(checkin.photoStoragePath)) return checkin.photoStoragePath;
  if (isCheckinStoragePath(checkin.photoUrl)) return checkin.photoUrl;
  if (checkin.id) return checkinPhotoPath(checkin.id);
  return null;
}

export function checkinHasPhoto(checkin) {
  if (!checkin) return false;
  if (isHttpUrl(checkin.photoUrl)) return true;
  if (isCheckinStoragePath(checkin.photoPath)) return true;
  if (isCheckinStoragePath(checkin.photoStoragePath)) return true;
  return Boolean(checkin.id && (checkin.submittedAt || checkin.status));
}

export function missionHasPhoto(submission) {
  return typeof submission?.photoStoragePath === "string" && submission.photoStoragePath.length > 0;
}

/** Call on admin pages after login so photo reads start with a fresh token. */
export function primeStorageAuth() {
  return ensureAdminStorageAccess().catch(() => null);
}

/** Warm photo read (e.g. on pointer hover). */
export function prefetchPhotoUrl(pathOrCheckin) {
  const path = typeof pathOrCheckin === "string"
    ? pathOrCheckin
    : resolvePhotoPath(pathOrCheckin);
  if (!path || isHttpUrl(path)) return;
  resolveAdminPhotoUrl(path).catch(() => {});
}

export async function uploadCheckinPhoto(checkinId, jpegBlob) {
  const photoPath = checkinPhotoPath(checkinId);
  const storageRef = ref(storage, photoPath);
  await uploadBytes(storageRef, jpegBlob, {
    contentType: "image/jpeg",
    cacheControl: "private,max-age=60",
  });
  urlCache.delete(photoPath);
  return { photoPath };
}

export async function resolveCheckinPhotoUrl(checkin) {
  if (isHttpUrl(checkin?.photoUrl)) return checkin.photoUrl;
  const path = resolvePhotoPath(checkin);
  if (!path) return null;
  try {
    return await resolveAdminPhotoUrl(path);
  } catch (err) {
    logPhotoError("storage", err, { path, checkinId: checkin?.id });
    throw err;
  }
}

export async function deleteCheckinPhoto(checkin) {
  const path = resolvePhotoPath(checkin);
  if (!path || isHttpUrl(path)) return false;
  await ensureAdminStorageAccess();
  try {
    await deleteObject(ref(storage, path));
    urlCache.delete(path);
    return true;
  } catch (err) {
    if (err?.code === "storage/object-not-found") return false;
    logPhotoError("storage", err, { path });
    return false;
  }
}

function randomPhotoId() {
  if (globalThis.crypto?.randomUUID) {
    return crypto.randomUUID().replace(/-/g, "");
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function missionPhotoPath(groupId, missionId) {
  return `mission-photos/${groupId}/${missionId}/${randomPhotoId()}.jpg`;
}

export function everlandMissionPhotoPath(groupId, missionId) {
  return `mission-photos/everland/${groupId}/${missionId}/${randomPhotoId()}.jpg`;
}

export async function uploadMissionPhoto(groupId, missionId, jpegBlob, photoPath) {
  const path = photoPath || missionPhotoPath(groupId, missionId);
  await uploadBytes(ref(storage, path), jpegBlob, {
    contentType: "image/jpeg",
    cacheControl: "private,max-age=60",
  });
  return { photoPath: path };
}

export async function uploadEverlandMissionPhoto(groupId, missionId, jpegBlob, photoPath) {
  const path = photoPath || everlandMissionPhotoPath(groupId, missionId);
  await uploadBytes(ref(storage, path), jpegBlob, {
    contentType: "image/jpeg",
    cacheControl: "private,max-age=60",
  });
  return { photoPath: path };
}

export async function resolveMissionPhotoUrl(photoStoragePath) {
  if (!photoStoragePath) return null;
  if (isHttpUrl(photoStoragePath)) return photoStoragePath;
  const path = normalizeStoragePath(photoStoragePath);
  if (!path || !isMissionStoragePath(path)) return null;
  try {
    return await resolveAdminPhotoUrl(path);
  } catch (err) {
    logPhotoError("storage", err, { path });
    throw err;
  }
}
