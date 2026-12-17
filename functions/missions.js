"use strict";

/** Answer keys live only in Cloud Functions. Do not copy this file into public/. */

const EXHIBITS = [
  {
    id: "exhibit-2",
    hall: "제2전시관",
    name: "겨레의 시련",
    missionIds: ["mission-2-1", "mission-2-2", "mission-2-3"],
  },
  {
    id: "exhibit-3",
    hall: "제3전시관",
    name: "겨레의 함성",
    missionIds: ["mission-3-1", "mission-3-2", "mission-3-3"],
  },
  {
    id: "exhibit-4",
    hall: "제4전시관",
    name: "평화누리",
    missionIds: ["mission-4-1"],
  },
  {
    id: "exhibit-5",
    hall: "제5전시관",
    name: "나라 되찾기",
    missionIds: ["mission-5-1", "mission-5-2", "mission-5-3", "mission-5-4"],
  },
];

const MISSIONS = {
  "mission-2-1": {
    type: "answer",
    exhibitId: "exhibit-2",
    title: "대한제국의 개혁",
    accepted: ["광무개혁", "광무 개혁"],
  },
  "mission-2-2": {
    type: "answer",
    exhibitId: "exhibit-2",
    title: "동학농민운동의 문서",
    accepted: ["사발통문", "사발 통문"],
  },
  "mission-2-3": {
    type: "photo",
    exhibitId: "exhibit-2",
    title: "나라를 빼앗기는 순간",
  },
  "mission-3-1": {
    type: "answer",
    exhibitId: "exhibit-3",
    title: "2·8 독립선언",
    accepted: ["2·8 독립선언서", "2.8 독립선언서", "2·8독립선언서", "2.8독립선언서"],
  },
  "mission-3-2": {
    type: "answer",
    exhibitId: "exhibit-3",
    title: "3·1 독립선언",
    accepted: ["3·1 독립선언서", "3.1 독립선언서", "3·1독립선언서", "3.1독립선언서"],
  },
  "mission-3-3": {
    type: "photo",
    exhibitId: "exhibit-3",
    title: "대한독립 만세!",
  },
  "mission-4-1": {
    type: "photo",
    exhibitId: "exhibit-4",
    title: "윤동주의 「길」",
  },
  "mission-5-1": {
    type: "answer",
    exhibitId: "exhibit-5",
    title: "독립군의 승리",
    accepted: ["봉오동 전투", "봉오동전투"],
  },
  "mission-5-2": {
    type: "answer",
    exhibitId: "exhibit-5",
    title: "회중시계의 주인",
    accepted: ["윤봉길", "윤봉길 의사"],
  },
  "mission-5-3": {
    type: "answer",
    exhibitId: "exhibit-5",
    title: "안중근의 평화사상",
    accepted: ["동양평화론", "동양 평화론"],
  },
  "mission-5-4": {
    type: "photo",
    exhibitId: "exhibit-5",
    title: "독립전쟁의 승리",
  },
};

const ALL_MISSION_IDS = EXHIBITS.flatMap((ex) => ex.missionIds);

function normalizeAnswer(raw) {
  let s = String(raw || "").normalize("NFKC").trim().toLowerCase();
  s = s.replace(/[\s\u00a0\u3000]/g, "");
  s = s.replace(/[·•∙‧⋅ㆍ･]/g, "");
  s = s.replace(/[.\u3002]/g, "");
  s = s.replace(/[-–—―]/g, "");
  s = s.replace(/["""'''']/g, "");
  s = s.replace(/[()[\]{}「」『』<>《》]/g, "");
  s = s.replace(/(의사|선생|님)$/g, "");
  return s;
}

function answersMatch(input, accepted) {
  const got = normalizeAnswer(input);
  if (!got) return false;
  return (accepted || []).some((item) => normalizeAnswer(item) === got);
}

function exhibitById(id) {
  return EXHIBITS.find((ex) => ex.id === id) || null;
}

function computeProgress(completedMissionIds) {
  const allowed = new Set(ALL_MISSION_IDS);
  const ids = [];
  for (const id of completedMissionIds || []) {
    if (allowed.has(id) && !ids.includes(id)) ids.push(id);
  }
  const completedExhibitIds = EXHIBITS
    .filter((ex) => ex.missionIds.every((id) => ids.includes(id)))
    .map((ex) => ex.id);
  return {
    completedMissionIds: ids,
    completedExhibitIds,
    totalCompleted: ids.length,
    allCompleted: ids.length >= ALL_MISSION_IDS.length,
  };
}

function isShortId(v) {
  return typeof v === "string" && v.length > 0 && v.length <= 128;
}

function photoPathOk(groupId, missionId, photoStoragePath) {
  if (typeof photoStoragePath !== "string") return false;
  if (photoStoragePath.length > 240) return false;
  const prefix = `mission-photos/${groupId}/${missionId}/`;
  if (!photoStoragePath.startsWith(prefix)) return false;
  const fileName = photoStoragePath.slice(prefix.length);
  return /^[A-Za-z0-9_-]+\.jpg$/.test(fileName) && !fileName.includes("/");
}

module.exports = {
  EXHIBITS,
  MISSIONS,
  ALL_MISSION_IDS,
  TOTAL_MISSIONS: ALL_MISSION_IDS.length,
  normalizeAnswer,
  answersMatch,
  exhibitById,
  computeProgress,
  isShortId,
  photoPathOk,
};
