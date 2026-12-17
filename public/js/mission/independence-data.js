export const INDEPENDENCE_EXHIBITS = [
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

export const INDEPENDENCE_MISSIONS = {
  "mission-2-1": {
    id: "mission-2-1",
    exhibitId: "exhibit-2",
    type: "answer",
    title: "대한제국의 개혁",
    prompt: "대한제국은 '옛것을 근본으로 삼고 새것을 참고한다'는 구본신참의 원칙에 따라 어떤 개혁을 추진했을까요?",
  },
  "mission-2-2": {
    id: "mission-2-2",
    exhibitId: "exhibit-2",
    type: "answer",
    title: "동학농민운동의 문서",
    prompt: "참가자의 이름을 원을 중심으로 빙 둘러 적어 주모자가 드러나지 않게 만든 문서를 무엇이라고 할까요?",
  },
  "mission-2-3": {
    id: "mission-2-3",
    exhibitId: "exhibit-2",
    type: "photo",
    title: "나라를 빼앗기는 순간",
    prompt: "일본이 우리나라의 권리를 빼앗는 조약 체결 또는 국권 침탈과 관련된 전시 장면을 찾아보세요.\n그 장면을 배경으로 조원 모두가 분노한 표정을 지어 사진을 찍어 주세요.",
    successMessage: "사진 미션 완료",
  },
  "mission-3-1": {
    id: "mission-3-1",
    exhibitId: "exhibit-3",
    type: "answer",
    title: "2·8 독립선언",
    prompt: "1919년 2월 8일 일본 유학생들이 도쿄에서 발표한 독립선언서는 무엇일까요?",
  },
  "mission-3-2": {
    id: "mission-3-2",
    exhibitId: "exhibit-3",
    type: "answer",
    title: "3·1 독립선언",
    prompt: "1919년 3월 1일 민족대표 33인이 서명하고 우리 민족의 독립을 선언한 문서는 무엇일까요?",
  },
  "mission-3-3": {
    id: "mission-3-3",
    exhibitId: "exhibit-3",
    type: "photo",
    title: "대한독립 만세!",
    prompt: "3·1운동을 표현한 전시 공간을 찾아보세요.\n조원 모두가 '대한독립 만세!'를 외치는 자세로 사진을 찍어 주세요.",
    successMessage: "사진 미션 완료",
  },
  "mission-4-1": {
    id: "mission-4-1",
    exhibitId: "exhibit-4",
    type: "photo",
    title: "윤동주의 「길」",
    prompt: "제4전시관에서 윤동주의 시 「길」을 찾아보세요.\n시 「길」이 보이도록 조원들과 함께 사진을 찍어 주세요.",
    successMessage: "윤동주의 「길」 미션 완료",
  },
  "mission-5-1": {
    id: "mission-5-1",
    exhibitId: "exhibit-5",
    type: "answer",
    title: "독립군의 승리",
    prompt: "1920년 홍범도 등이 이끄는 독립군 연합 부대가 일본군을 크게 물리친 전투는 무엇일까요?",
  },
  "mission-5-2": {
    id: "mission-5-2",
    exhibitId: "exhibit-5",
    type: "answer",
    title: "회중시계의 주인",
    prompt: "의거 직전 김구 선생의 회중시계와 자신의 시계를 바꾼 독립운동가는 누구일까요?",
  },
  "mission-5-3": {
    id: "mission-5-3",
    exhibitId: "exhibit-5",
    type: "answer",
    title: "안중근의 평화사상",
    prompt: "안중근 의사가 옥중에서 집필한, 동양의 평화를 위한 생각을 담은 책은 무엇일까요?",
  },
  "mission-5-4": {
    id: "mission-5-4",
    exhibitId: "exhibit-5",
    type: "photo",
    title: "독립전쟁의 승리",
    prompt: "독립전쟁에서 승리하여 환호하는 모습을 표현한 전시 또는 독립군·광복군 관련 전시 공간을 찾아보세요.\n조원 모두가 승리한 독립군처럼 힘찬 자세로 사진을 찍어 주세요.",
    successMessage: "사진 미션 완료",
  },
};

export const ALL_INDEPENDENCE_MISSION_IDS = INDEPENDENCE_EXHIBITS.flatMap((ex) => ex.missionIds);
export const TOTAL_INDEPENDENCE_MISSIONS = ALL_INDEPENDENCE_MISSION_IDS.length;

export function exhibitById(id) {
  return INDEPENDENCE_EXHIBITS.find((ex) => ex.id === id) || null;
}

export function missionById(id) {
  return INDEPENDENCE_MISSIONS[id] || null;
}
