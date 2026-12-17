import { app } from "./firebase-core.js";
import {
  getFunctions,
  httpsCallable,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";

export const functions = getFunctions(app, "asia-northeast3");

export function callFunction(name, data, opts = {}) {
  const callable = httpsCallable(functions, name, {
    timeout: opts.timeout ?? 70_000,
  });
  return callable(data);
}
