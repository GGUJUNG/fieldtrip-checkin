import { readStudentParams } from "../student/data.js";
import { queryString } from "../common/utils.js";

const TITLES = {
  independence: "독립기념관 미션",
  everland: "에버랜드 미션",
};

const app = document.getElementById("app");
const params = readStudentParams();
const key = document.body.dataset.mission || "";
const title = TITLES[key] || "미션";
const back = `/mission/${queryString({ classId: params.classId, groupId: params.groupId })}`;

app.innerHTML = `
  <a class="back-link" href="${back}">← 미션 선택</a>
  <header class="student-head">
    <h1 class="page-title">${title}</h1>
  </header>
  <div class="card">
    <p class="muted" style="margin:0;font-size:1.1rem">미션 내용은 준비 중입니다.</p>
  </div>
`;
