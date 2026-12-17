import { app } from "./firebase-core.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

export const auth = getAuth(app);

const persistenceReady = setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn("[auth] persistence", err);
});

let authStateReady = null;

/** Wait for persistence + first auth state callback (user may be null). */
export function authReady() {
  if (auth.currentUser) return Promise.resolve();
  if (!authStateReady) {
    authStateReady = persistenceReady.then(
      () =>
        new Promise((resolve) => {
          const unsub = onAuthStateChanged(auth, () => {
            unsub();
            resolve();
          });
        })
    );
  }
  return authStateReady;
}
