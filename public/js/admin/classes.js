import { requireAdmin } from "./auth.js";
import { mountAdminNav } from "./nav.js";
import {
  loadAllClasses,
  loadAllGroups,
  loadAllStudents,
  deleteGroupAccessByGroup,
  nextSortOrder,
  swapSortOrder,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  writeBatch,
  serverTimestamp,
} from "./data.js";
import { db } from "../firebase-core.js";
import {
  escapeHtml,
  friendlyError,
  sortByOrder,
} from "../common/utils.js";
import { openModal, confirmDialog, showToast, setEmpty } from "../common/ui.js";

const adminReady = requireAdmin();
const rosterReady = Promise.all([
  loadAllClasses(),
  loadAllGroups(),
  loadAllStudents(),
]);

await adminReady;
mountAdminNav("/admin/classes/");

const listEl = document.getElementById("classList");
let classes = [];
let groups = [];
let students = [];

async function refresh() {
  listEl.innerHTML = `<div class="loading-state">정보를 불러오는 중...</div>`;
  try {
    const first = rosterReady;
    // After first paint, subsequent refreshes hit the network again.
    const loader = refresh._loaded
      ? Promise.all([loadAllClasses(), loadAllGroups(), loadAllStudents()])
      : first;
    refresh._loaded = true;
    [classes, groups, students] = await loader;
    render();
  } catch (e) {
    listEl.innerHTML = `<div class="empty-state"><div class="empty-state__title">${escapeHtml(friendlyError(e))}</div></div>`;
  }
}

function groupsOf(classId) {
  return groups.filter((g) => g.classId === classId).sort(sortByOrder);
}
function studentsOf(groupId) {
  return students.filter((s) => s.groupId === groupId).sort(sortByOrder);
}

function render() {
  if (!classes.length) {
    setEmpty(listEl, "아직 등록된 반이 없습니다.", "먼저 반을 만들어 주세요.",
      `<button type="button" class="btn btn--primary" id="emptyAddClass">+ 반 추가</button>`);
    listEl.querySelector("#emptyAddClass")?.addEventListener("click", addClass);
    return;
  }

  listEl.innerHTML = classes.map((c) => {
    const gs = groupsOf(c.id);
    const stuCount = students.filter((s) => s.classId === c.id).length;
    return `
      <article class="card class-block" data-class="${c.id}">
        <div class="class-block__head">
          <div>
            <h2 style="margin:0">${escapeHtml(c.name)}</h2>
            <div class="muted">${gs.length}개 조 · 학생 ${stuCount}명</div>
          </div>
          <div class="row-actions">
            <button type="button" class="btn" data-act="class-up">▲</button>
            <button type="button" class="btn" data-act="class-down">▼</button>
            <button type="button" class="btn" data-act="class-rename">이름 수정</button>
            <button type="button" class="btn btn--danger" data-act="class-del">삭제</button>
            <button type="button" class="btn btn--primary" data-act="group-add">+ 조 추가</button>
          </div>
        </div>
        ${gs.length === 0 ? `
          <div class="empty-state" style="padding:20px">
            <div class="empty-state__title">이 반에는 아직 조가 없습니다.</div>
            <button type="button" class="btn btn--primary" data-act="group-add">+ 조 추가</button>
          </div>` : gs.map((g) => {
            const st = studentsOf(g.id);
            const names = st.map((s) => s.name).join(" · ") || "학생 없음";
            return `
              <div class="group-row" data-group="${g.id}">
                <strong>${escapeHtml(g.name)}</strong>
                <div class="group-row__meta">${st.length}명</div>
                <div class="group-row__names">${escapeHtml(names)}</div>
                <div class="row-actions">
                  <button type="button" class="btn" data-act="group-up">▲</button>
                  <button type="button" class="btn" data-act="group-down">▼</button>
                  <button type="button" class="btn" data-act="group-manage">관리</button>
                  <button type="button" class="btn" data-act="group-rename">이름 수정</button>
                  <button type="button" class="btn btn--danger" data-act="group-del">조 삭제</button>
                </div>
              </div>`;
          }).join("")}
      </article>`;
  }).join("");

  listEl.querySelectorAll("[data-class]").forEach((block) => {
    const classId = block.dataset.class;
    block.querySelectorAll(":scope > .class-block__head [data-act], :scope > .empty-state [data-act]").forEach((btn) => {
      btn.addEventListener("click", () => handleClassAct(btn.dataset.act, classId));
    });
  });

  listEl.querySelectorAll("[data-group]").forEach((row) => {
    const groupId = row.dataset.group;
    const classId = row.closest("[data-class]")?.dataset.class;
    row.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => handleGroupAct(btn.dataset.act, classId, groupId));
    });
  });
}

async function handleClassAct(act, classId) {
  const cls = classes.find((c) => c.id === classId);
  if (act === "group-add") return addGroup(classId);
  if (act === "class-rename") return renameClass(cls);
  if (act === "class-del") return deleteClass(cls);
  if (act === "class-up" || act === "class-down") {
    const idx = classes.findIndex((c) => c.id === classId);
    const j = act === "class-up" ? idx - 1 : idx + 1;
    if (j < 0 || j >= classes.length) return;
    await swapSortOrder("classes", classes[idx], classes[j]);
    return refresh();
  }
}

async function handleGroupAct(act, classId, groupId) {
  const group = groups.find((g) => g.id === groupId);
  if (!group) return;
  if (act === "group-manage") return manageGroup(classId, group);
  if (act === "group-rename") return renameGroup(group);
  if (act === "group-del") return deleteGroup(group);
  if (act === "group-up" || act === "group-down") {
    const list = groupsOf(classId);
    const idx = list.findIndex((g) => g.id === groupId);
    const j = act === "group-up" ? idx - 1 : idx + 1;
    if (j < 0 || j >= list.length) return;
    await swapSortOrder("groups", list[idx], list[j]);
    return refresh();
  }
}

async function addClass() {
  const data = await openModal({
    title: "반 추가",
    confirmText: "추가",
    bodyHtml: `
      <form>
        <div class="field">
          <label for="name">반 이름</label>
          <input id="name" name="name" required placeholder="예: 6학년 1반" maxlength="40" />
        </div>
      </form>`,
  });
  if (!data) return;
  const name = data.name.trim();
  if (!name) return;
  const id = doc(collection(db, "classes")).id;
  await setDoc(doc(db, "classes", id), {
    name,
    sortOrder: await nextSortOrder(classes),
    createdAt: serverTimestamp(),
  });
  showToast("반을 추가했습니다.", "ok");
  refresh();
}

async function renameClass(cls) {
  const data = await openModal({
    title: "반 이름 수정",
    confirmText: "저장",
    bodyHtml: `
      <form>
        <div class="field">
          <label for="name">반 이름</label>
          <input id="name" name="name" required value="${escapeHtml(cls.name)}" maxlength="40" />
        </div>
      </form>`,
  });
  if (!data) return;
  await updateDoc(doc(db, "classes", cls.id), { name: data.name.trim() });
  showToast("반 이름을 수정했습니다.", "ok");
  refresh();
}

async function deleteClass(cls) {
  const gs = groupsOf(cls.id);
  const msg = gs.length
    ? "이 반에 등록된 조와 학생이 모두 삭제됩니다. 정말 삭제하시겠습니까?"
    : `"${cls.name}" 반을 삭제할까요?`;
  if (!(await confirmDialog(msg, { title: "반 삭제", danger: true, confirmText: "삭제" }))) return;
  const batch = writeBatch(db);
  for (const g of gs) {
    await deleteGroupAccessByGroup(g.id);
    studentsOf(g.id).forEach((s) => batch.delete(doc(db, "students", s.id)));
    batch.delete(doc(db, "groups", g.id));
  }
  batch.delete(doc(db, "classes", cls.id));
  await batch.commit();
  showToast("반을 삭제했습니다.", "ok");
  refresh();
}

async function addGroup(classId) {
  const data = await openModal({
    title: "조 추가",
    confirmText: "추가",
    bodyHtml: `
      <form>
        <div class="field">
          <label for="name">조 이름</label>
          <input id="name" name="name" required placeholder="예: 1조" maxlength="40" />
        </div>
      </form>`,
  });
  if (!data) return;
  const id = doc(collection(db, "groups")).id;
  await setDoc(doc(db, "groups", id), {
    classId,
    name: data.name.trim(),
    sortOrder: await nextSortOrder(groupsOf(classId)),
    createdAt: serverTimestamp(),
  });
  showToast("조를 추가했습니다.", "ok");
  refresh();
}

async function renameGroup(group) {
  const data = await openModal({
    title: "조 이름 수정",
    confirmText: "저장",
    bodyHtml: `
      <form>
        <div class="field">
          <label for="name">조 이름</label>
          <input id="name" name="name" required value="${escapeHtml(group.name)}" maxlength="40" />
        </div>
      </form>`,
  });
  if (!data) return;
  await updateDoc(doc(db, "groups", group.id), { name: data.name.trim() });
  showToast("조 이름을 수정했습니다.", "ok");
  refresh();
}

async function deleteGroup(group) {
  if (!(await confirmDialog(`"${group.name}" 조와 소속 학생이 삭제됩니다. 계속할까요?`, {
    title: "조 삭제", danger: true, confirmText: "삭제",
  }))) return;
  const batch = writeBatch(db);
  studentsOf(group.id).forEach((s) => batch.delete(doc(db, "students", s.id)));
  batch.delete(doc(db, "groups", group.id));
  await batch.commit();
  await deleteGroupAccessByGroup(group.id);
  showToast("조를 삭제했습니다.", "ok");
  refresh();
}

async function manageGroup(classId, group) {
  const cls = classes.find((c) => c.id === classId);
  const renderBody = () => {
    const st = studentsOf(group.id);
    return `
      <div class="muted" style="margin-bottom:8px">${escapeHtml(cls?.name || "")} · ${escapeHtml(group.name)}</div>
      <div class="muted" style="margin-bottom:12px">학생 ${st.length}명</div>
      <div id="stuList" style="display:grid;gap:8px;margin-bottom:12px">
        ${st.length ? st.map((s) => `
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:8px 10px">
            <strong>${escapeHtml(s.name)}</strong>
            <span class="row-actions">
              <button type="button" class="btn" data-stu="${s.id}" data-act="up">▲</button>
              <button type="button" class="btn" data-stu="${s.id}" data-act="down">▼</button>
              <button type="button" class="btn" data-stu="${s.id}" data-act="rename">수정</button>
              <button type="button" class="btn" data-stu="${s.id}" data-act="move">이동</button>
              <button type="button" class="btn btn--danger" data-stu="${s.id}" data-act="del">삭제</button>
            </span>
          </div>`).join("") : `<div class="empty-state" style="padding:16px"><div class="empty-state__title">이 조에는 아직 학생이 없습니다.</div></div>`}
      </div>
      <div class="row-actions">
        <button type="button" class="btn btn--primary" data-act="add-one">+ 학생 추가</button>
        <button type="button" class="btn" data-act="add-many">여러 명 추가</button>
      </div>`;
  };

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  const paint = () => {
    overlay.innerHTML = `
      <div class="modal" style="width:min(560px,100%)">
        <div class="modal__head">조 관리</div>
        <div class="modal__body">${renderBody()}</div>
        <div class="modal__foot">
          <button type="button" class="btn btn--primary" data-act="close">닫기</button>
        </div>
      </div>`;
    bind();
  };
  const bind = () => {
    overlay.querySelector('[data-act="close"]').onclick = () => {
      overlay.remove();
      refresh();
    };
    overlay.querySelector('[data-act="add-one"]')?.addEventListener("click", async () => {
      const data = await openModal({
        title: "학생 추가",
        confirmText: "추가",
        bodyHtml: `<form><div class="field"><label for="name">학생 이름</label><input name="name" id="name" required maxlength="30" /></div></form>`,
      });
      if (!data?.name?.trim()) return;
      await addStudents(group, [data.name.trim()]);
      paint();
    });
    overlay.querySelector('[data-act="add-many"]')?.addEventListener("click", async () => {
      const data = await openModal({
        title: "학생 여러 명 추가",
        confirmText: "추가",
        bodyHtml: `
          <form>
            <div class="field">
              <label for="names">한 줄에 한 명씩 입력하세요</label>
              <textarea name="names" id="names" rows="8" required placeholder="김민수&#10;이서준"></textarea>
            </div>
          </form>`,
      });
      if (!data) return;
      const names = String(data.names || "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      if (!names.length) return;
      // update confirm label feel — just add
      await addStudents(group, names);
      showToast(`${names.length}명 추가했습니다.`, "ok");
      paint();
    });
    overlay.querySelectorAll("[data-stu]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const sid = btn.dataset.stu;
        const act = btn.dataset.act;
        const stu = students.find((s) => s.id === sid);
        if (!stu) return;
        if (act === "del") {
          if (!(await confirmDialog(`${stu.name} 학생을 삭제할까요?`, { danger: true, confirmText: "삭제" }))) return;
          await deleteDoc(doc(db, "students", sid));
          students = students.filter((s) => s.id !== sid);
          paint();
        } else if (act === "rename") {
          const data = await openModal({
            title: "학생 이름 수정",
            confirmText: "저장",
            bodyHtml: `<form><div class="field"><label for="name">이름</label><input name="name" id="name" required value="${escapeHtml(stu.name)}" maxlength="30" /></div></form>`,
          });
          if (!data) return;
          await updateDoc(doc(db, "students", sid), { name: data.name.trim() });
          stu.name = data.name.trim();
          paint();
        } else if (act === "move") {
          await moveStudent(stu);
          // reload local caches partially
          students = await loadAllStudents();
          paint();
        } else if (act === "up" || act === "down") {
          const list = studentsOf(group.id);
          const idx = list.findIndex((s) => s.id === sid);
          const j = act === "up" ? idx - 1 : idx + 1;
          if (j < 0 || j >= list.length) return;
          await swapSortOrder("students", list[idx], list[j]);
          students = await loadAllStudents();
          paint();
        }
      });
    });
  };
  document.body.appendChild(overlay);
  paint();
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      overlay.remove();
      refresh();
    }
  });
}

async function addStudents(group, names) {
  const existing = studentsOf(group.id);
  let order = await nextSortOrder(existing);
  const batch = writeBatch(db);
  for (const name of names) {
    const id = doc(collection(db, "students")).id;
    batch.set(doc(db, "students", id), {
      classId: group.classId,
      groupId: group.id,
      name,
      sortOrder: order++,
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
  students = await loadAllStudents();
}

async function moveStudent(stu) {
  const options = groups
    .map((g) => {
      const c = classes.find((x) => x.id === g.classId);
      return `<option value="${g.id}" ${g.id === stu.groupId ? "selected" : ""}>${escapeHtml(c?.name || "")} ${escapeHtml(g.name)}</option>`;
    })
    .join("");
  const data = await openModal({
    title: `${stu.name} 조 이동`,
    confirmText: "학생 이동",
    bodyHtml: `
      <p class="muted">현재: ${escapeHtml(classes.find((c) => c.id === stu.classId)?.name || "")} ${escapeHtml(groups.find((g) => g.id === stu.groupId)?.name || "")}</p>
      <form>
        <div class="field">
          <label for="groupId">이동할 조</label>
          <select id="groupId" name="groupId" required>${options}</select>
        </div>
      </form>`,
  });
  if (!data) return;
  const target = groups.find((g) => g.id === data.groupId);
  if (!target || target.id === stu.groupId) return;
  await updateDoc(doc(db, "students", stu.id), {
    groupId: target.id,
    classId: target.classId,
  });
  showToast("학생을 이동했습니다.", "ok");
}

document.getElementById("btnAddClass").addEventListener("click", addClass);
refresh();
