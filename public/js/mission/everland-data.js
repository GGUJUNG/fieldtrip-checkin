export const EVERLAND_PROGRAM_ID = "everland";

export const EVERLAND_MISSIONS = {
  "everland-day1-meeting": {
    id: "everland-day1-meeting",
    type: "photo",
    day: "day1",
    dayLabel: "1일차",
    title: "퍼레이드 집합장소",
    prompt:
      "퍼레이드가 끝난 뒤 모일\n집합장소를 미리 찾아가세요.\n\n아래 지도를 보고 표시된 장소를 찾은 뒤\n조원 모두가 나오도록 사진을 찍어 제출하세요.",
    hintImage: "/assets/missions/everland/day1-meeting-guide.png",
    successMessage: "1일차 집합장소 확인 완료",
  },
  "everland-day2-meeting": {
    id: "everland-day2-meeting",
    type: "photo",
    day: "day2",
    dayLabel: "2일차",
    title: "귀가 전 집합장소",
    prompt:
      "2일차 자유활동이 끝난 뒤\n집으로 출발하기 전에 모일 장소를 찾아가세요.\n\n아래 지도를 보고 표시된 장소를 찾은 뒤\n조원 모두가 나오도록 사진을 찍어 제출하세요.",
    hintImage: "/assets/missions/everland/day2-meeting-guide.png",
    successMessage: "2일차 집합장소 확인 완료",
  },
};

export const EVERLAND_MISSION_LIST = [
  EVERLAND_MISSIONS["everland-day1-meeting"],
  EVERLAND_MISSIONS["everland-day2-meeting"],
];

export const TOTAL_EVERLAND_MISSIONS = EVERLAND_MISSION_LIST.length;

export function everlandMissionById(id) {
  return EVERLAND_MISSIONS[id] || null;
}
