import { app } from "./firebase-core.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

export const storage = getStorage(app, `gs://${firebaseConfig.storageBucket}`);
