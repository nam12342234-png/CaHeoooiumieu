import {
  db, collection, addDoc, updateDoc, deleteDoc, doc,
  state, escapeText, fileToDataUrl, fileToText, bindDropZone, openModal
} from "./store.js";
import { renderTimeGridSection } from "./timegrid.js";

function renderMindmapCard(mm) {
  const rawLines = (mm.linesText || "").split("\n").map(l => l.trim()).filter(Boolean);
  const root = rawLines[0] || mm.title;
  const branches = rawLines.slice(1);
  return `
    <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="font-semibold text-sm">${escapeText(mm.title)} <span class="text-xs text-slate-400 font-normal">(${escapeText(mm.subject || "")})</span></span>
        <div class="flex items-center gap-2">
          <button onclick="openEditMindmapModal('${mm.id}')" class="text-xs text-indigo-600 font-semibold hover:underline">Sửa nhánh</button>
          <button onclick="deleteDocItem('mindmaps', '${mm.id}')" class="text-xs text-rose-600">Xóa</button>
        </div>
      </div>
      <div class="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
        <div class="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold shrink-0 shadow-sm">${escapeText(root)}</div>
        <div class="hidden sm:block text-indigo-300 font-bold">→</div>
        <div class="flex flex-wrap gap-1.5">
          ${branches.length === 0
            ? `<span class="text-xs text-slate-400 italic">Chưa có nhánh phụ</span>`
            : branches.map(b => `<span class="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs text-slate-700 shadow-2xs">${escapeText(b.replace(/^[-*•]\s*/, ""))}</span>`).join("")
          }
        </div>
      </div>
    </div>
  `;
}

export function renderPersonalSpace(owner) {
  const label = owner === "nam" ? state.profile.namName : state.profile.ngocName;
  const accent = owner === "nam" ? "sky" : "pink";
  const schedules = state.schedules.filter(x => x.owner === owner);
  const assignments = state.assignments.filter(x => x.owner === owner);
  const mistakes = state.mistakes.filter(x => x.owner === owner);
  const mindmaps = state.mindmaps.filter(x => x.owner === owner);
  const models3d = state.models3d.filter(x => x.owner === owner);

  return `
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-2 bg-${accent}-50 border border-${accent}-200 rounded-2xl p-4">
        <div>
          <h2 class="font-bold text-lg text-${accent}-900">Không gian học tập của ${escapeText(label)}</h2>
          <p class="text-xs text-${accent}-700">Bảng thời gian biểu cá nhân, lịch học, bài tập, câu sai, sơ đồ tư duy và mô hình 3D tự động đồng bộ.</p>
        </div>
      </div>

      ${renderTimeGridSection(owner, accent)}

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-base">Lịch học & Nhắc nhở</h3>
            <button onclick="openAddScheduleModal('${owner}')" class="px-3 py-1.5 rounded-lg bg-${accent}-600 text-white text-xs font-semibold hover:opacity-90">+ Thêm lịch</button>
          </div>
          ${schedules.length === 0
            ? `<p class="text-xs text-slate-400 py-6 text-center border border-dashed rounded-xl">Chưa có lịch học nào. Bấm "+ Thêm lịch" để tạo.</p>`
            : `<div class="space-y-2 max-h-72 overflow-y-auto custom-scroll">
                ${schedules.map(s => `
                  <div class="p-3 rounded-xl border border-slate-100 bg-slate-50 flex items-start justify-between gap-2">
                    <div>
                      <div class="text-xs font-semibold text-${accent}-600">${escapeText(s.subject || "")} • ${escapeText(s.time || "")}</div>
                      <div class="font-semibold text-sm ${s.done ? 'line-through text-slate-400' : ''}">${escapeText(s.title)}</div>
                      ${s.note ? `<div class="text-xs text-slate-500 mt-0.5">${escapeText(s.note)}</div>` : ""}
                    </div>
                    <div class="flex items-center gap-1.5">
                      <button onclick="toggleScheduleDone('${s.id}', ${!s.done})" class="px-2 py-1 rounded bg-white border text-xs">${s.done ? "Chưa xong" : "Xong"}</button>
                      <button onclick="deleteDocItem('schedules', '${s.id}')" class="px-2 py-1 rounded bg-rose-50 text-rose-600 text-xs">Xóa</button>
                    </div>
                  </div>
                `).join("")}
              </div>`
          }
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-base">Kho bài tập & File</h3>
            <button onclick="openAddAssignmentModal('${owner}')" class="px-3 py-1.5 rounded-lg bg-${accent}-600 text-white text-xs font-semibold hover:opacity-90">+ Thêm bài tập</button>
          </div>
          ${assignments.length === 0
            ? `<p class="text-xs text-slate-400 py-6 text-center border border-dashed rounded-xl">Chưa có bài tập hay file nào. Bấm "+ Thêm bài tập" hoặc kéo thả file vào khung thêm.</p>`
            : `<div class="space-y-2 max-h-72 overflow-y-auto custom-scroll">
                ${assignments.map(a => `
                  <div class="p-3 rounded-xl border border-slate-100 bg-slate-50 flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-${accent}-600">${escapeText(a.subject || "Môn học")}</div>
                      <div class="font-semibold text-sm truncate">${escapeText(a.title)}</div>
                      ${a.content ? `<p class="text-xs text-slate-600 mt-0.5 whitespace-pre-line">${escapeText(a.content)}</p>` : ""}
                      ${a.fileData ? `<a href="${a.fileData}" download="${escapeText(a.fileName || 'tai-lieu')}" class="inline-block mt-1.5 text-xs text-sky-600 underline font-medium">Tải file: ${escapeText(a.fileName || 'Tệp đính kèm')}</a>` : ""}
                    </div>
                    <button onclick="deleteDocItem('assignments', '${a.id}')" class="px-2 py-1 rounded bg-rose-50 text-rose-600 text-xs shrink-0">Xóa</button>
                  </div>
                `).join("")}
              </div>`
          }
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm lg:col-span-2">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="font-bold text-base">Nhật ký câu sai</h3>
              <p class="text-xs text-slate-500">Lưu lại các câu làm sai để hai bạn cùng xem lại và viết lời giải thích cho nhau.</p>
            </div>
            <button onclick="openAddMistakeModal('${owner}')" class="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:opacity-90">+ Ghi câu sai</button>
          </div>
          ${mistakes.length === 0
            ? `<p class="text-xs text-slate-400 py-6 text-center border border-dashed rounded-xl">Chưa có câu sai nào được ghi lại.</p>`
            : `<div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${mistakes.map(m => `
                  <div class="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-1.5">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-bold text-amber-700">${escapeText(m.subject || "Môn học")}</span>
                      <button onclick="deleteDocItem('mistakes', '${m.id}')" class="text-xs text-rose-600 hover:underline">Xóa</button>
                    </div>
                    <div class="font-semibold text-sm text-slate-800">${escapeText(m.question)}</div>
                    ${m.myAnswer ? `<div class="text-xs text-rose-600">Đáp án đã chọn/làm: ${escapeText(m.myAnswer)}</div>` : ""}
                    ${m.rightAnswer ? `<div class="text-xs text-emerald-700 font-medium">Đáp án đúng: ${escapeText(m.rightAnswer)}</div>` : ""}
                    <div class="pt-1 border-t border-amber-200/70">
                      <div class="text-xs text-slate-700"><span class="font-semibold">Ghi chú giảng bài:</span> ${escapeText(m.tutorNote || "Chưa có ghi chú")}</div>
                      <button onclick="openTutorNoteModal('${m.id}', '${encodeURIComponent(m.tutorNote || "")}')" class="mt-1.5 text-xs text-sky-700 font-semibold hover:underline">
                        Viết / Sửa lời giảng bài
                      </button>
                    </div>
                  </div>
                `).join("")}
              </div>`
          }
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="font-bold text-base">Sơ đồ tư duy</h3>
              <p class="text-xs text-slate-500">Tạo nhánh tư duy hoặc kéo thả file văn bản/ghi chú để nạp nhanh.</p>
            </div>
            <button onclick="openAddMindmapModal('${owner}')" class="px-3 py-1.5 rounded-lg bg-${accent}-600 text-white text-xs font-semibold hover:opacity-90">+ Tạo sơ đồ</button>
          </div>
          ${mindmaps.length === 0
            ? `<p class="text-xs text-slate-400 py-6 text-center border border-dashed rounded-xl">Chưa có sơ đồ tư duy nào. Nhập ý chính và nhánh phụ để tự vẽ.</p>`
            : `<div class="space-y-3 max-h-80 overflow-y-auto custom-scroll">
                ${mindmaps.map(mm => renderMindmapCard(mm)).join("")}
              </div>`
          }
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div class="flex items-center justify-between mb-3">
            <div>
              <h3 class="font-bold text-base">Mô hình 3D học tập</h3>
              <p class="text-xs text-slate-500">Dán link hoặc kéo thả file .glb để xoay 360° trực tiếp.</p>
            </div>
            <button onclick="openAdd3dModal('${owner}')" class="px-3 py-1.5 rounded-lg bg-${accent}-600 text-white text-xs font-semibold hover:opacity-90">+ Thêm mô hình 3D</button>
          </div>
          ${models3d.length === 0
            ? `<p class="text-xs text-slate-400 py-6 text-center border border-dashed rounded-xl">Chưa có mô hình 3D nào. Thêm link hoặc kéo thả file .glb.</p>`
            : `<div class="space-y-3 max-h-80 overflow-y-auto custom-scroll">
                ${models3d.map(item => `
                  <div class="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                    <div class="flex items-center justify-between">
                      <div>
                        <span class="text-xs font-semibold text-${accent}-600">${escapeText(item.subject || "")}</span>
                        <div class="font-semibold text-sm">${escapeText(item.title)}</div>
                      </div>
                      <button onclick="deleteDocItem('models3d', '${item.id}')" class="text-xs text-rose-600">Xóa</button>
                    </div>
                    <model-viewer src="${item.glbUrlOrData}" camera-controls auto-rotate style="width: 100%; height: 210px; background: #e2e8f0; border-radius: 12px;"></model-viewer>
                  </div>
                `).join("")}
              </div>`
          }
        </div>
      </div>
    </div>
  `;
}

window.toggleScheduleDone = async (id, done) => {
  await updateDoc(doc(db, "schedules", id), { done });
};

window.openAddScheduleModal = (owner) => {
  openModal(`
    <h3 class="font-bold text-lg mb-3">Thêm lịch học & nhắc nhở</h3>
    <form onsubmit="submitSchedule(event, '${owner}')" class="space-y-3">
      <input name="subject" required placeholder="Môn học (VD: Toán, Lý, Hóa, Anh...)" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="title" required placeholder="Nội dung học / tên bài" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="time" required placeholder="Thời gian (VD: 19:30 hôm nay hoặc Thứ 3 - 18:00)" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <textarea name="note" rows="2" placeholder="Ghi chú nhắc nhở (tùy chọn)" class="w-full px-3 py-2 rounded-xl border text-sm"></textarea>
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">Lưu</button>
      </div>
    </form>
  `);
};

window.submitSchedule = async (e, owner) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await addDoc(collection(db, "schedules"), {
    owner,
    subject: fd.get("subject"),
    title: fd.get("title"),
    time: fd.get("time"),
    note: fd.get("note") || "",
    done: false,
    createdAt: Date.now()
  });
  window.closeModal();
};

let droppedAssignmentFile = null;
window.openAddAssignmentModal = (owner) => {
  droppedAssignmentFile = null;
  openModal(`
    <h3 class="font-bold text-lg mb-3">Thêm bài tập / File lưu trữ</h3>
    <form id="assignment-form" onsubmit="submitAssignment(event, '${owner}')" class="space-y-3">
      <input name="subject" required placeholder="Môn học" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="title" required placeholder="Tiêu đề bài tập / tài liệu" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <textarea name="content" rows="3" placeholder="Đề bài, lời giải hoặc ghi chú..." class="w-full px-3 py-2 rounded-xl border text-sm"></textarea>
      <div id="assignment-drop-zone" class="drop-zone text-xs text-slate-600">
        <p class="font-semibold text-violet-700">Kéo thả file hoặc ảnh vào đây (tối đa 750KB)</p>
        <p id="assignment-drop-status" class="text-[11px] text-slate-400 mt-1">Hoặc chọn file thủ công bên dưới</p>
        <input type="file" name="file" class="text-xs mt-2" />
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">Lưu</button>
      </div>
    </form>
  `);
  bindDropZone("assignment-drop-zone", async (file) => {
    if (file.size > 750 * 1024) throw new Error("File vượt quá 750KB.");
    droppedAssignmentFile = file;
    const form = document.getElementById("assignment-form");
    if (form && !form.title.value.trim()) {
      form.title.value = file.name.replace(/\.[^/.]+$/, "");
    }
    document.getElementById("assignment-drop-status").textContent = "Đã nhận file: " + file.name;
  });
};

window.submitAssignment = async (e, owner) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const pickedFile = fd.get("file");
  const file = (pickedFile && pickedFile.size > 0) ? pickedFile : droppedAssignmentFile;
  try {
    const fileData = (file && file.size > 0) ? await fileToDataUrl(file) : "";
    await addDoc(collection(db, "assignments"), {
      owner,
      subject: fd.get("subject"),
      title: fd.get("title"),
      content: fd.get("content") || "",
      fileName: (file && file.size > 0) ? file.name : "",
      fileData,
      createdAt: Date.now()
    });
    droppedAssignmentFile = null;
    window.closeModal();
  } catch (err) {
    alert(err.message);
  }
};

window.openSendAssignmentToPartnerModal = () => {
  droppedAssignmentFile = null;
  const targetOwner = state.activeRole === "nam" ? "ngoc" : "nam";
  const targetName = targetOwner === "nam" ? state.profile.namName : state.profile.ngocName;
  openModal(`
    <h3 class="font-bold text-lg mb-3">Giao bài tập trực tiếp cho ${escapeText(targetName)}</h3>
    <form id="assignment-form" onsubmit="submitAssignment(event, '${targetOwner}')" class="space-y-3">
      <input name="subject" required placeholder="Môn học" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="title" required placeholder="Tên bài tập giao" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <textarea name="content" rows="3" placeholder="Nội dung đề bài hoặc dặn dò..." class="w-full px-3 py-2 rounded-xl border text-sm"></textarea>
      <div id="assignment-drop-zone" class="drop-zone text-xs text-slate-600">
        <p class="font-semibold text-violet-700">Kéo thả file hoặc ảnh bài tập vào đây (tối đa 750KB)</p>
        <p id="assignment-drop-status" class="text-[11px] text-slate-400 mt-1">Hoặc chọn file thủ công bên dưới</p>
        <input type="file" name="file" class="text-xs mt-2" />
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold">Gửi bài</button>
      </div>
    </form>
  `);
  bindDropZone("assignment-drop-zone", async (file) => {
    if (file.size > 750 * 1024) throw new Error("File vượt quá 750KB.");
    droppedAssignmentFile = file;
    document.getElementById("assignment-drop-status").textContent = "Đã nhận file: " + file.name;
  });
};

window.openAddMistakeModal = (owner) => {
  openModal(`
    <h3 class="font-bold text-lg mb-3">Ghi nhật ký câu sai</h3>
    <form onsubmit="submitMistake(event, '${owner}')" class="space-y-3">
      <input name="subject" required placeholder="Môn học" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <textarea name="question" rows="2" required placeholder="Nội dung câu hỏi / bài toán làm sai" class="w-full px-3 py-2 rounded-xl border text-sm"></textarea>
      <input name="myAnswer" placeholder="Đáp án / cách làm bị sai" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="rightAnswer" placeholder="Đáp án đúng" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <textarea name="tutorNote" rows="2" placeholder="Lời giải thích / ghi chú giảng bài" class="w-full px-3 py-2 rounded-xl border text-sm"></textarea>
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold">Lưu câu sai</button>
      </div>
    </form>
  `);
};

window.submitMistake = async (e, owner) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await addDoc(collection(db, "mistakes"), {
    owner,
    subject: fd.get("subject"),
    question: fd.get("question"),
    myAnswer: fd.get("myAnswer") || "",
    rightAnswer: fd.get("rightAnswer") || "",
    tutorNote: fd.get("tutorNote") || "",
    createdAt: Date.now()
  });
  window.closeModal();
};

window.openTutorNoteModal = (id, encodedNote) => {
  const current = decodeURIComponent(encodedNote || "");
  openModal(`
    <h3 class="font-bold text-lg mb-3">Ghi chú giảng bài cho câu sai</h3>
    <form onsubmit="saveTutorNote(event, '${id}')" class="space-y-3">
      <textarea name="tutorNote" rows="4" class="w-full px-3 py-2 rounded-xl border text-sm" placeholder="Nhập hướng dẫn giải, mẹo nhớ hoặc lưu ý...">${escapeText(current)}</textarea>
      <div class="flex justify-end gap-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">Cập nhật</button>
      </div>
    </form>
  `);
};

window.saveTutorNote = async (e, id) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await updateDoc(doc(db, "mistakes", id), { tutorNote: fd.get("tutorNote") || "" });
  window.closeModal();
};

window.openAddMindmapModal = (owner) => {
  openModal(`
    <h3 class="font-bold text-lg mb-3">Tạo sơ đồ tư duy</h3>
    <form id="mindmap-form" onsubmit="submitMindmap(event, '${owner}')" class="space-y-3">
      <input name="subject" placeholder="Môn học" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="title" required placeholder="Tên chủ đề sơ đồ" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <div id="mindmap-drop-zone" class="drop-zone text-xs text-slate-600">
        <p class="font-semibold text-indigo-700">Kéo thả file .txt / .md vào đây để tự điền các dòng nhánh</p>
      </div>
      <textarea name="linesText" rows="6" required placeholder="Dòng 1: Ý trung tâm&#10;Dòng 2: Nhánh 1&#10;Dòng 3: Nhánh 2&#10;Dòng 4: Nhánh 3" class="w-full px-3 py-2 rounded-xl border text-sm"></textarea>
      <div class="flex justify-end gap-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Tạo sơ đồ</button>
      </div>
    </form>
  `);
  bindDropZone("mindmap-drop-zone", async (file) => {
    const text = await fileToText(file);
    const form = document.getElementById("mindmap-form");
    if (form) {
      form.linesText.value = text;
      if (!form.title.value.trim()) {
        form.title.value = file.name.replace(/\.[^/.]+$/, "");
      }
    }
  });
};

window.submitMindmap = async (e, owner) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await addDoc(collection(db, "mindmaps"), {
    owner,
    subject: fd.get("subject") || "",
    title: fd.get("title"),
    linesText: fd.get("linesText"),
    createdAt: Date.now()
  });
  window.closeModal();
};

window.openEditMindmapModal = (id) => {
  const mm = state.mindmaps.find(x => x.id === id);
  if (!mm) return;
  openModal(`
    <h3 class="font-bold text-lg mb-3">Sửa sơ đồ tư duy: ${escapeText(mm.title)}</h3>
    <form onsubmit="updateMindmap(event, '${id}')" class="space-y-3">
      <input name="subject" value="${escapeText(mm.subject || "")}" placeholder="Môn học" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="title" required value="${escapeText(mm.title)}" placeholder="Tên chủ đề sơ đồ" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <textarea name="linesText" rows="7" required class="w-full px-3 py-2 rounded-xl border text-sm">${escapeText(mm.linesText || "")}</textarea>
      <div class="flex justify-end gap-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold">Lưu thay đổi</button>
      </div>
    </form>
  `);
};

window.updateMindmap = async (e, id) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await updateDoc(doc(db, "mindmaps", id), {
    subject: fd.get("subject") || "",
    title: fd.get("title"),
    linesText: fd.get("linesText")
  });
  window.closeModal();
};

let dropped3dDataUrl = "";
window.openAdd3dModal = (owner) => {
  dropped3dDataUrl = "";
  openModal(`
    <h3 class="font-bold text-lg mb-3">Thêm mô hình 3D (.glb)</h3>
    <form id="model3d-form" onsubmit="submit3d(event, '${owner}')" class="space-y-3">
      <input name="subject" placeholder="Môn học (VD: Hình học, Hóa học, Sinh học)" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <input name="title" required placeholder="Tên mô hình 3D" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <div id="model3d-drop-zone" class="drop-zone text-xs text-slate-600">
        <p class="font-semibold text-sky-700">Kéo thả file .glb vào đây (tối đa 750KB)</p>
        <p id="model3d-drop-status" class="text-[11px] text-slate-400 mt-1">Hoặc dán link trực tiếp tới file .glb bên dưới</p>
      </div>
      <input name="glbUrl" required placeholder="Link .glb hoặc tự điền khi kéo thả file .glb" class="w-full px-3 py-2 rounded-xl border text-sm" />
      <div class="flex justify-end gap-2">
        <button type="button" onclick="closeModal()" class="px-4 py-2 rounded-xl bg-slate-100 text-sm">Hủy</button>
        <button type="submit" class="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold">Thêm mô hình</button>
      </div>
    </form>
  `);
  bindDropZone("model3d-drop-zone", async (file) => {
    const dataUrl = await fileToDataUrl(file);
    dropped3dDataUrl = dataUrl;
    const form = document.getElementById("model3d-form");
    if (form) {
      form.glbUrl.value = dataUrl;
      if (!form.title.value.trim()) {
        form.title.value = file.name.replace(/\.[^/.]+$/, "");
      }
    }
    document.getElementById("model3d-drop-status").textContent = "Đã nạp file 3D: " + file.name;
  });
};

window.submit3d = async (e, owner) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  await addDoc(collection(db, "models3d"), {
    owner,
    subject: fd.get("subject") || "",
    title: fd.get("title"),
    glbUrlOrData: dropped3dDataUrl || fd.get("glbUrl"),
    createdAt: Date.now()
  });
  dropped3dDataUrl = "";
  window.closeModal();
};
