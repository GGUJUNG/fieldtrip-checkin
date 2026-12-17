"use strict";

const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const {
  MISSIONS,
  ALL_MISSION_IDS,
  answersMatch,
  exhibitById,
  computeProgress,
  isShortId,
  photoPathOk,
} = require("./missions");
const {
  EVERLAND_MISSION_IDS,
  EVERLAND_MISSIONS,
  computeEverlandProgress,
  everlandPhotoPathOk,
  everlandStoragePrefix,
} = require("./everland-missions");
const { createPhotoArchive } = require("./photo-archive");

setGlobalOptions({
  region: "asia-northeast3",
  maxInstances: 20,
});

admin.initializeApp();
const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

exports.createPhotoArchive = createPhotoArchive;

function getBucket() {
  const cfg = JSON.parse(process.env.FIREBASE_CONFIG || "{}");
  const name = cfg.storageBucket || "schooltrip-checkin.firebasestorage.app";
  return admin.storage().bucket(name);
}

const CALL_OPTS = {
  cors: true,
  invoker: "public",
  timeoutSeconds: 30,
};

function onlyKnown(data) {
  return data && typeof data === "object" ? data : {};
}

async function loadGroupContext(groupId) {
  const groupSnap = await db.doc(`groups/${groupId}`).get();
  if (!groupSnap.exists) {
    throw new HttpsError("not-found", "group-not-found");
  }
  const group = groupSnap.data() || {};
  const classId = String(group.classId || "");
  if (!isShortId(classId)) {
    throw new HttpsError("failed-precondition", "class-missing");
  }
  const classSnap = await db.doc(`classes/${classId}`).get();
  if (!classSnap.exists) {
    throw new HttpsError("not-found", "class-not-found");
  }
  const cls = classSnap.data() || {};
  return {
    classId,
    className: String(cls.name || "").slice(0, 80),
    groupId,
    groupName: String(group.name || "").slice(0, 80),
  };
}

async function assertAdmin(uid) {
  if (!uid) throw new HttpsError("unauthenticated", "auth-required");
  const snap = await db.doc(`adminUsers/${uid}`).get();
  if (!snap.exists || snap.data()?.role !== "admin") {
    throw new HttpsError("permission-denied", "not-admin");
  }
}

/** Sync Firebase Auth custom claim for Storage rules (avoids cross-service Firestore lookup). */
exports.syncAdminClaim = onCall(CALL_OPTS, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "auth-required");
  const snap = await db.doc(`adminUsers/${uid}`).get();
  const isAdmin = snap.exists && snap.data()?.role === "admin";
  await admin.auth().setCustomUserClaims(uid, isAdmin ? { admin: true } : {});
  return { admin: isAdmin };
});

function submissionId(groupId, missionId) {
  return `${groupId}_${missionId}`;
}

function progressPayload(ctx, computed, prev) {
  const payload = {
    groupId: ctx.groupId,
    classId: ctx.classId,
    venue: "independence",
    completedMissionIds: computed.completedMissionIds,
    completedExhibitIds: computed.completedExhibitIds,
    totalCompleted: computed.totalCompleted,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (computed.allCompleted) {
    payload.allCompletedAt = prev?.allCompletedAt || FieldValue.serverTimestamp();
  } else {
    payload.allCompletedAt = FieldValue.delete();
  }
  return payload;
}

function everlandProgressPayload(ctx, computed, prev) {
  const payload = {
    groupId: ctx.groupId,
    classId: ctx.classId,
    programId: "everland",
    completedMissionIds: computed.completedMissionIds,
    totalCompleted: computed.totalCompleted,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (computed.allCompleted) {
    payload.allCompletedAt = prev?.allCompletedAt || FieldValue.serverTimestamp();
  } else {
    payload.allCompletedAt = FieldValue.delete();
  }
  return payload;
}

async function writeEverlandCompletion({ ctx, mission, missionId, photoStoragePath }) {
  const progressRef = db.doc(`everlandProgress/${ctx.groupId}`);
  const subRef = db.doc(`missionSubmissions/${submissionId(ctx.groupId, missionId)}`);

  return db.runTransaction(async (t) => {
    const progSnap = await t.get(progressRef);
    const prev = progSnap.exists ? progSnap.data() : {};
    const before = computeEverlandProgress(prev.completedMissionIds || []);
    const already = before.completedMissionIds.includes(missionId);
    const afterIds = already
      ? before.completedMissionIds
      : [...before.completedMissionIds, missionId];
    const computed = computeEverlandProgress(afterIds);

    if (!already) {
      t.set(subRef, {
        classId: ctx.classId,
        className: ctx.className,
        groupId: ctx.groupId,
        groupName: ctx.groupName,
        programId: "everland",
        missionId,
        missionTitle: mission.title,
        missionType: "photo",
        day: mission.day || "",
        answer: "",
        photoStoragePath: photoStoragePath || "",
        completedAt: FieldValue.serverTimestamp(),
      });
    }

    t.set(progressRef, everlandProgressPayload(ctx, computed, prev), { merge: true });

    return {
      alreadyCompleted: already,
      allCompleted: computed.allCompleted,
      totalCompleted: computed.totalCompleted,
    };
  });
}

async function writeCompletion({ ctx, mission, missionId, answer, photoStoragePath }) {
  const exhibit = exhibitById(mission.exhibitId);
  const progressRef = db.doc(`missionProgress/${ctx.groupId}`);
  const subRef = db.doc(`missionSubmissions/${submissionId(ctx.groupId, missionId)}`);

  return db.runTransaction(async (t) => {
    const progSnap = await t.get(progressRef);
    const prev = progSnap.exists ? progSnap.data() : {};
    const before = computeProgress(prev.completedMissionIds || []);
    const already = before.completedMissionIds.includes(missionId);
    const afterIds = already
      ? before.completedMissionIds
      : [...before.completedMissionIds, missionId];
    const computed = computeProgress(afterIds);

    if (!already) {
      t.set(subRef, {
        classId: ctx.classId,
        className: ctx.className,
        groupId: ctx.groupId,
        groupName: ctx.groupName,
        exhibitId: mission.exhibitId,
        exhibitName: exhibit ? `${exhibit.hall} - ${exhibit.name}` : "",
        missionId,
        missionTitle: mission.title,
        missionType: mission.type,
        answer: mission.type === "answer" ? String(answer || "").trim().slice(0, 80) : "",
        photoStoragePath: mission.type === "photo" ? photoStoragePath : "",
        completedAt: FieldValue.serverTimestamp(),
      });
    }

    t.set(progressRef, progressPayload(ctx, computed, prev), { merge: true });

    return {
      alreadyCompleted: already,
      exhibitCompleted: computed.completedExhibitIds.includes(mission.exhibitId),
      allCompleted: computed.allCompleted,
      totalCompleted: computed.totalCompleted,
    };
  });
}

exports.checkMissionAnswer = onCall(CALL_OPTS, async (request) => {
  const data = onlyKnown(request.data);
  const missionId = data.missionId;
  const groupId = data.groupId;
  const answer = data.answer;

  if (!isShortId(missionId) || !isShortId(groupId)) {
    throw new HttpsError("invalid-argument", "invalid-id");
  }
  if (typeof answer !== "string") {
    throw new HttpsError("invalid-argument", "invalid-answer");
  }
  if (answer.length > 80) {
    throw new HttpsError("invalid-argument", "answer-too-long");
  }

  const mission = MISSIONS[missionId];
  if (!mission) throw new HttpsError("not-found", "mission-not-found");
  if (mission.type !== "answer") {
    throw new HttpsError("failed-precondition", "not-answer-mission");
  }

  const ctx = await loadGroupContext(groupId);

  const progressSnap = await db.doc(`missionProgress/${groupId}`).get();
  const alreadyIds = computeProgress(progressSnap.data()?.completedMissionIds || []).completedMissionIds;
  if (alreadyIds.includes(missionId)) {
    const computed = computeProgress(alreadyIds);
    return {
      correct: true,
      alreadyCompleted: true,
      exhibitCompleted: computed.completedExhibitIds.includes(mission.exhibitId),
      allCompleted: computed.allCompleted,
    };
  }

  if (!answersMatch(answer, mission.accepted)) {
    return { correct: false };
  }

  const result = await writeCompletion({
    ctx,
    mission,
    missionId,
    answer,
    photoStoragePath: "",
  });
  return {
    correct: true,
    alreadyCompleted: result.alreadyCompleted,
    exhibitCompleted: result.exhibitCompleted,
    allCompleted: result.allCompleted,
  };
});

exports.completeMissionPhoto = onCall(CALL_OPTS, async (request) => {
  const data = onlyKnown(request.data);
  const missionId = data.missionId;
  const groupId = data.groupId;
  const photoStoragePath = data.photoStoragePath;

  if (!isShortId(missionId) || !isShortId(groupId)) {
    throw new HttpsError("invalid-argument", "invalid-id");
  }

  const mission = MISSIONS[missionId] || EVERLAND_MISSIONS[missionId];
  if (!mission) throw new HttpsError("not-found", "mission-not-found");
  if (mission.type !== "photo") {
    throw new HttpsError("failed-precondition", "not-photo-mission");
  }

  const isEverland = EVERLAND_MISSION_IDS.includes(missionId);
  if (isEverland) {
    if (!everlandPhotoPathOk(groupId, missionId, photoStoragePath)) {
      throw new HttpsError("invalid-argument", "invalid-photo-path");
    }
  } else if (!photoPathOk(groupId, missionId, photoStoragePath)) {
    throw new HttpsError("invalid-argument", "invalid-photo-path");
  }

  const ctx = await loadGroupContext(groupId);

  if (isEverland) {
    const progressSnap = await db.doc(`everlandProgress/${groupId}`).get();
    const alreadyIds = computeEverlandProgress(progressSnap.data()?.completedMissionIds || []).completedMissionIds;
    if (alreadyIds.includes(missionId)) {
      const computed = computeEverlandProgress(alreadyIds);
      return {
        ok: true,
        alreadyCompleted: true,
        allCompleted: computed.allCompleted,
        totalCompleted: computed.totalCompleted,
      };
    }

    const bucket = getBucket();
    const file = bucket.file(photoStoragePath);
    const [exists] = await file.exists();
    if (!exists) {
      throw new HttpsError("failed-precondition", "photo-missing");
    }

    const result = await writeEverlandCompletion({
      ctx,
      mission,
      missionId,
      photoStoragePath,
    });
    return {
      ok: true,
      alreadyCompleted: result.alreadyCompleted,
      allCompleted: result.allCompleted,
      totalCompleted: result.totalCompleted,
    };
  }

  const progressSnap = await db.doc(`missionProgress/${groupId}`).get();
  const alreadyIds = computeProgress(progressSnap.data()?.completedMissionIds || []).completedMissionIds;
  if (alreadyIds.includes(missionId)) {
    const computed = computeProgress(alreadyIds);
    return {
      ok: true,
      alreadyCompleted: true,
      exhibitCompleted: computed.completedExhibitIds.includes(mission.exhibitId),
      allCompleted: computed.allCompleted,
    };
  }

  const bucket = getBucket();
  const file = bucket.file(photoStoragePath);
  const [exists] = await file.exists();
  if (!exists) {
    throw new HttpsError("failed-precondition", "photo-missing");
  }

  const result = await writeCompletion({
    ctx,
    mission,
    missionId,
    answer: "",
    photoStoragePath,
  });
  return {
    ok: true,
    alreadyCompleted: result.alreadyCompleted,
    exhibitCompleted: result.exhibitCompleted,
    allCompleted: result.allCompleted,
  };
});

exports.resetMission = onCall(CALL_OPTS, async (request) => {
  await assertAdmin(request.auth?.uid);
  const data = onlyKnown(request.data);
  const missionId = data.missionId;
  const groupId = data.groupId;

  if (!isShortId(missionId) || !isShortId(groupId)) {
    throw new HttpsError("invalid-argument", "invalid-id");
  }

  const isEverland = EVERLAND_MISSION_IDS.includes(missionId);
  if (!isEverland && !ALL_MISSION_IDS.includes(missionId)) {
    throw new HttpsError("not-found", "mission-not-found");
  }

  const ctx = await loadGroupContext(groupId);
  const subRef = db.doc(`missionSubmissions/${submissionId(ctx.groupId, missionId)}`);
  const subSnap = await subRef.get();
  const photoStoragePath = String(subSnap.data()?.photoStoragePath || "");

  if (isEverland) {
    const progressRef = db.doc(`everlandProgress/${ctx.groupId}`);
    await db.runTransaction(async (t) => {
      const progSnap = await t.get(progressRef);
      const prev = progSnap.exists ? progSnap.data() : {};
      const computed = computeEverlandProgress(
        (prev.completedMissionIds || []).filter((id) => id !== missionId)
      );
      t.delete(subRef);
      t.set(progressRef, everlandProgressPayload(ctx, computed, prev), { merge: true });
    });

    const prefix = everlandStoragePrefix(groupId, missionId);
    try {
      const bucket = getBucket();
      const [files] = await bucket.getFiles({ prefix });
      await Promise.all(files.map((f) => f.delete().catch(() => {})));
      if (photoStoragePath && !photoStoragePath.startsWith(prefix)) {
        await bucket.file(photoStoragePath).delete().catch(() => {});
      }
    } catch (err) {
      console.warn("resetMission everland storage cleanup", err);
    }
    return { ok: true };
  }

  const progressRef = db.doc(`missionProgress/${ctx.groupId}`);

  await db.runTransaction(async (t) => {
    const progSnap = await t.get(progressRef);
    const prev = progSnap.exists ? progSnap.data() : {};
    const computed = computeProgress(
      (prev.completedMissionIds || []).filter((id) => id !== missionId)
    );
    t.delete(subRef);
    t.set(progressRef, progressPayload(ctx, computed, prev), { merge: true });
  });

  const prefix = `mission-photos/${groupId}/${missionId}/`;
  try {
    const bucket = getBucket();
    const [files] = await bucket.getFiles({ prefix });
    await Promise.all(files.map((f) => f.delete().catch(() => {})));
    if (photoStoragePath && !photoStoragePath.startsWith(prefix)) {
      await bucket.file(photoStoragePath).delete().catch(() => {});
    }
  } catch (err) {
    console.warn("resetMission storage cleanup", err);
  }

  return { ok: true };
});
