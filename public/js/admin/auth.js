import { db } from "../firebase-core.js";
import { auth, authReady } from "../firebase-auth.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { callFunction } from "../firebase-functions.js";

export { authReady };

/** Shared teacher account. Password is never stored in code. */
export const ADMIN_EMAIL = "teacher@fieldtrip-checkin.com";

const ADMIN_CACHE_KEY = "ftAdminOk.v1";
let adminCheckInflight = null;
let claimSyncInflight = null;

function readAdminCache(uid) {
  try {
    const raw = sessionStorage.getItem(ADMIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.uid === uid && parsed.ok === true) return true;
  } catch {
    /* ignore */
  }
  return null;
}

function writeAdminCache(uid, ok) {
  try {
    if (ok) sessionStorage.setItem(ADMIN_CACHE_KEY, JSON.stringify({ uid, ok: true }));
    else sessionStorage.removeItem(ADMIN_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

/** Set auth custom claim { admin: true } for Storage rules. Non-blocking on page load. */
export async function syncAdminClaim(user) {
  if (!user) return false;
  if (claimSyncInflight) return claimSyncInflight;
  claimSyncInflight = (async () => {
    try {
      const token = await user.getIdTokenResult();
      if (token.claims?.admin) return true;
      const { data } = await callFunction("syncAdminClaim", {});
      await user.getIdToken(true);
      return Boolean(data?.admin);
    } finally {
      claimSyncInflight = null;
    }
  })();
  return claimSyncInflight;
}

export async function isAdminUser(user) {
  if (!user) return false;
  if (readAdminCache(user.uid)) return true;
  if (adminCheckInflight?.uid === user.uid) return adminCheckInflight.promise;
  const promise = (async () => {
    const snap = await getDoc(doc(db, "adminUsers", user.uid));
    const ok = snap.exists() && snap.data()?.role === "admin";
    writeAdminCache(user.uid, ok);
    return ok;
  })();
  adminCheckInflight = { uid: user.uid, promise };
  try {
    return await promise;
  } finally {
    if (adminCheckInflight?.promise === promise) adminCheckInflight = null;
  }
}

export function adminLoginError(err) {
  const code = err?.code || "";
  const msg = String(err?.message || "");
  if (code === "not-admin") return "관리자 권한이 없는 계정입니다.";
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/invalid-login-credentials"
  ) {
    return "비밀번호가 올바르지 않습니다.";
  }
  if (code === "auth/network-request-failed" || code === "unavailable" || /network/i.test(msg)) {
    return "인터넷 연결을 확인해 주세요.";
  }
  if (code === "auth/too-many-requests") {
    return "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.";
  }
  return "관리자 계정 설정을 확인해 주세요.";
}

async function resolveAuthUser() {
  await authReady();
  if (auth.currentUser) return auth.currentUser;
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user || null);
    });
  });
}

export async function getCurrentAdmin() {
  const user = await resolveAuthUser();
  if (!user) return null;
  try {
    return (await isAdminUser(user)) ? user : null;
  } catch {
    return null;
  }
}

/** Redirect to login if not admin. Returns user when authorized. */
export async function requireAdmin() {
  const user = await resolveAuthUser();
  if (!user) {
    location.replace("/admin/");
    return new Promise(() => {});
  }
  try {
    const ok = await isAdminUser(user);
    if (!ok) {
      writeAdminCache(user.uid, false);
      await signOut(auth);
      location.replace("/admin/?error=forbidden");
      return new Promise(() => {});
    }
  } catch {
    location.replace("/admin/?error=network");
    return new Promise(() => {});
  }
  primeAdminSession(user);
  return user;
}

export function primeAdminSession(user) {
  if (!user) return;
  // Claim sync + storage token warm-up — do not block page paint.
  syncAdminClaim(user).catch(() => {});
  import("../common/storage-photos.js")
    .then(({ primeStorageAuth }) => primeStorageAuth())
    .catch(() => {});
}

export async function loginAdmin(password) {
  await authReady();
  const cred = await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
  const ok = await isAdminUser(cred.user);
  if (!ok) {
    writeAdminCache(cred.user.uid, false);
    await signOut(auth);
    const err = new Error("not-admin");
    err.code = "not-admin";
    throw err;
  }
  writeAdminCache(cred.user.uid, true);
  // Claim sync in background so redirect is immediate.
  syncAdminClaim(cred.user).catch(() => {});
  return cred.user;
}

export async function logoutAdmin() {
  writeAdminCache("", false);
  try {
    sessionStorage.removeItem(ADMIN_CACHE_KEY);
  } catch {
    /* ignore */
  }
  await signOut(auth);
  location.href = "/";
}
