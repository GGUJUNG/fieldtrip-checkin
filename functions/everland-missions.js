"use strict";

const EVERLAND_MISSION_IDS = ["everland-day1-meeting", "everland-day2-meeting"];

const EVERLAND_MISSIONS = {
  "everland-day1-meeting": {
    type: "photo",
    day: "day1",
    dayLabel: "1일차",
    title: "퍼레이드 집합장소",
  },
  "everland-day2-meeting": {
    type: "photo",
    day: "day2",
    dayLabel: "2일차",
    title: "귀가 전 집합장소",
  },
};

function computeEverlandProgress(completedMissionIds) {
  const allowed = new Set(EVERLAND_MISSION_IDS);
  const ids = [];
  for (const id of completedMissionIds || []) {
    if (allowed.has(id) && !ids.includes(id)) ids.push(id);
  }
  return {
    completedMissionIds: ids,
    totalCompleted: ids.length,
    allCompleted: ids.length >= EVERLAND_MISSION_IDS.length,
  };
}

function everlandPhotoPathOk(groupId, missionId, photoStoragePath) {
  if (typeof photoStoragePath !== "string") return false;
  if (photoStoragePath.length > 280) return false;
  if (!EVERLAND_MISSION_IDS.includes(missionId)) return false;
  const prefix = `mission-photos/everland/${groupId}/${missionId}/`;
  if (!photoStoragePath.startsWith(prefix)) return false;
  const fileName = photoStoragePath.slice(prefix.length);
  return /^[A-Za-z0-9_-]+\.jpg$/.test(fileName) && !fileName.includes("/");
}

function everlandStoragePrefix(groupId, missionId) {
  return `mission-photos/everland/${groupId}/${missionId}/`;
}

module.exports = {
  EVERLAND_MISSION_IDS,
  EVERLAND_MISSIONS,
  TOTAL_EVERLAND_MISSIONS: EVERLAND_MISSION_IDS.length,
  computeEverlandProgress,
  everlandPhotoPathOk,
  everlandStoragePrefix,
};
