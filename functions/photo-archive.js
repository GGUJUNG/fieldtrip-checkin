"use strict";

const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const archiver = require("archiver");

function getBucket() {
  const cfg = JSON.parse(process.env.FIREBASE_CONFIG || "{}");
  const name = cfg.storageBucket || "schooltrip-checkin.firebasestorage.app";
  return admin.storage().bucket(name);
}

async function assertAdmin(uid) {
  if (!uid) throw new HttpsError("unauthenticated", "auth-required");
  const snap = await admin.firestore().doc(`adminUsers/${uid}`).get();
  if (!snap.exists || snap.data()?.role !== "admin") {
    throw new HttpsError("permission-denied", "not-admin");
  }
}

function stampName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `sadong-trip-photos-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/**
 * Stream a ZIP of all photos straight into Storage (no local temp file).
 */
function streamZipToStorage(bucket, files, exportPath, meta) {
  return new Promise((resolve, reject) => {
    const outFile = bucket.file(exportPath);
    const output = outFile.createWriteStream({
      resumable: false,
      metadata: {
        contentType: "application/zip",
        metadata: meta,
      },
    });
    const archive = archiver("zip", { zlib: { level: 1 } });
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    output.on("finish", () => {
      if (settled) return;
      settled = true;
      resolve();
    });
    output.on("error", fail);
    archive.on("error", fail);
    archive.on("warning", (err) => {
      if (err?.code !== "ENOENT") console.warn("archive warning", err);
    });
    archive.pipe(output);

    (async () => {
      for (const file of files) {
        try {
          // Stream each object — avoids loading every photo into memory.
          archive.append(file.createReadStream(), { name: file.name });
        } catch (err) {
          console.warn("photo archive skip", file.name, err?.message || err);
        }
      }
      await archive.finalize();
    })().catch(fail);
  });
}

/**
 * Build a ZIP of all check-in + mission photos on the server (avoids browser CORS),
 * upload to admin-exports/, return a Firebase download-token URL.
 */
exports.createPhotoArchive = onCall(
  {
    region: "asia-northeast3",
    cors: true,
    invoker: "public",
    timeoutSeconds: 540,
    memory: "2GiB",
  },
  async (request) => {
    await assertAdmin(request.auth?.uid);

    const bucket = getBucket();
    const prefixes = ["checkin-photos/", "mission-photos/"];
    const files = [];
    for (const prefix of prefixes) {
      const [batch] = await bucket.getFiles({ prefix });
      for (const file of batch) {
        const name = file.name || "";
        if (!name || name.endsWith("/")) continue;
        if (name.startsWith("admin-exports/")) continue;
        files.push(file);
      }
    }

    if (!files.length) {
      throw new HttpsError("not-found", "no-photos");
    }

    const base = stampName();
    const zipName = `${base}.zip`;
    const exportPath = `admin-exports/${zipName}`;
    const token = crypto.randomUUID();

    await streamZipToStorage(bucket, files, exportPath, {
      firebaseStorageDownloadTokens: token,
      createdBy: request.auth.uid,
      photoCount: String(files.length),
    });

    const downloadUrl =
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket.name)}` +
      `/o/${encodeURIComponent(exportPath)}?alt=media&token=${encodeURIComponent(token)}`;

    return {
      ok: true,
      fileName: zipName,
      photoCount: files.length,
      downloadUrl,
      storagePath: exportPath,
    };
  }
);
