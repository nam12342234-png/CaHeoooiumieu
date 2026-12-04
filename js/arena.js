/*
 * Learning Arena - 2-player realtime duel
 * Static web / ES Modules / Firebase Firestore 11.6.0
 * No Node.js backend and no bundler required.
 *
 * Required exports from ./store.js: db, state
 */

import { db, state } from "./store.js";
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const SUBJECTS = ["Toán", "Lý", "Hóa", "Anh", "Sử", "Sinh", "Tin"];
const FILTERS = ["Tất cả", ...SUBJECTS];
const SPEED_SECONDS = 15;
const REVEAL_MS = 2500;
const PAIRS_PER_ROUND = 6;
const MAX_JSON_BYTES = 800 * 1024;

let root = null;
let view = "idle";
let filterSubject = "Tất cả";
let sets = [];
let waitingRooms = [];
let recentHistory = [];
let unsubscribers = [];
let tickHandle = null;
let roomId = null;
let roomData = null;
let roomSet = null;
let roomSetLoading = false;
let notice = "";
let noticeKind = "info";
let modal = null;
let selectedTerm = null;
let selectedMeaning = null;
let matchNotice = "";
let matchNoticeUntil = 0;
let matchOrderKey = "";
let matchMeaningOrder = [];
let progressBusy = false;
const historyWriting = new Set();
const historyWritten = new Set();
let boundHandlers = false;

const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

function currentRole() {
  const role = state?.activeRole;
  return role === "nam" || role === "ngoc" ? role : null;
}

function roleName(role) {
  if (role === "nam") return state?.profile?.namName || "CaHeoo";
  if (role === "ngoc") return state?.profile?.ngocName || "Tiểu•๑miêu❥";
  return "Người chơi";
}

function roleAvatar(role) {
  const value = role === "nam"
    ? state?.profile?.namAvatar
    : role === "ngoc" ? state?.profile?.ngocAvatar : "";
  if (typeof value !== "string") return "";
  const url = value.trim();
  if (/^(https?:\/\/|data:image\/)/i.test(url)) return url;
  return "";
}

function avatarMarkup(role, size = "w-10 h-10") {
  const avatar = roleAvatar(role);
  if (avatar) {
    return `<img src="${esc(avatar)}" alt="" class="${size} rounded-full object-cover border border-white/20">`;
  }
  const initial = esc(roleName(role).trim().slice(0, 1) || (role === "nam" ? "N" : "M"));
  return `<div class="${size} rounded-full grid place-items-center bg-indigo-500/20 text-indigo-100 font-bold border border-white/15">${initial}</div>`;
}

function setNotice(message, kind = "info") {
  notice = message;
  noticeKind = kind;
  if (view === "library") renderLibrary();
}

function stopSubscriptions() {
  for (const unsubscribe of unsubscribers) {
    try { unsubscribe(); } catch (error) { console.warn("Arena unsubscribe failed:", error); }
  }
  unsubscribers = [];
}

function stopTimer() {
  if (tickHandle !== null) {
    clearInterval(tickHandle);
    tickHandle = null;
  }
}

function bindRootEvents() {
  if (!root || boundHandlers) return;
  root.addEventListener("click", handleClick);
  root.addEventListener("change", handleChange);
  root.addEventListener("dragover", handleDragOver);
  root.addEventListener("drop", handleDrop);
  boundHandlers = true;
}

function unbindRootEvents() {
  if (!root || !boundHandlers) return;
  root.removeEventListener("click", handleClick);
  root.removeEventListener("change", handleChange);
  root.removeEventListener("dragover", handleDragOver);
  root.removeEventListener("drop", handleDrop);
  boundHandlers = false;
}

/** Call this before the app replaces #app-main with another page. */
export function disposeArena() {
  stopSubscriptions();
  stopTimer();
  unbindRootEvents();
  root = null;
  view = "idle";
  roomId = null;
  roomData = null;
  roomSet = null;
  modal = null;
  selectedTerm = null;
  selectedMeaning = null;
  progressBusy = false;
}

/** Render the arena into the existing #app-main element. */
export function renderArena() {
  const appRoot = document.getElementById("app-main");
  if (!appRoot) {
    console.error("Learning Arena: không tìm thấy phần tử #app-main.");
    return;
  }
  disposeArena();
  root = appRoot;
  view = "library";
  filterSubject = "Tất cả";
  notice = "";
  modal = null;
  bindRootEvents();
  renderLibrary();
  subscribeLibrary();
}

function subscribeLibrary() {
  stopSubscriptions();
  const setsQuery = query(collection(db, "question_sets"));
  const roomsQuery = query(
    collection(db, "arena_rooms"),
    where("status", "==", "waiting")
  );
  const historyQuery = query(
    collection(db, "arena_history"),
    orderBy("finishedAtMs", "desc"),
    limit(6)
  );

  unsubscribers.push(onSnapshot(setsQuery, (snapshot) => {
    sets = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    sets.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "vi"));
    if (view === "library") renderLibrary();
  }, (error) => {
    console.error("question_sets listener:", error);
    setNotice("Không thể tải kho bộ đề. Hãy kiểm tra quyền đọc Firestore.", "error");
  }));

  unsubscribers.push(onSnapshot(roomsQuery, (snapshot) => {
    waitingRooms = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    waitingRooms.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    if (view === "library") renderLibrary();
  }, (error) => {
    console.error("arena_rooms listener:", error);
    setNotice("Không thể tải danh sách phòng. Hãy kiểm tra quyền đọc Firestore.", "error");
  }));

  unsubscribers.push(onSnapshot(historyQuery, (snapshot) => {
    recentHistory = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    if (view === "library") renderLibrary();
  }, (error) => {
    console.warn("arena_history listener:", error);
  }));
}

function filteredSets() {
  return filterSubject === "Tất cả"
    ? sets
    : sets.filter((item) => item.subject === filterSubject);
}

function modeLabel(mode) {
  if (mode === "speed") return "Thi trả lời nhanh";
  if (mode === "matching") return "Ghép cặp";
  return "Cả hai chế độ";
}

function modeSupports(set, mode) {
  const questions = Array.isArray(set?.questions) ? set.questions : [];
  if (mode === "speed") return questions.some((q) => Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answerIndex));
  if (mode === "matching") return questions.filter((q) => q.term && q.meaning).length >= 2;
  return false;
}

function noticeMarkup() {
  if (!notice) return "";
  const style = noticeKind === "error"
    ? "border-rose-400/30 bg-rose-500/10 text-rose-100"
    : noticeKind === "success"
      ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100"
      : "border-sky-400/30 bg-sky-500/10 text-sky-100";
  return `<div class="mb-4 rounded-xl border ${style} px-4 py-3 text-sm">${esc(notice)}</div>`;
}

function renderLibrary() {
  if (!root || view !== "library") return;
  const role = currentRole();
  const cards = filteredSets().map((set) => {
    const questions = Array.isArray(set.questions) ? set.questions : [];
    const speedCount = questions.filter((q) => Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answerIndex)).length;
    const pairCount = questions.filter((q) => q.term && q.meaning).length;
    const createdBy = set.createdBy ? roleName(set.createdBy) : "Thành viên";
    return `
      <article class="rounded-2xl border border-white/10 bg-slate-900/75 p-4 shadow-lg shadow-black/10">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="mb-2 flex flex-wrap items-center gap-2">
              <span class="rounded-full bg-indigo-400/15 px-2.5 py-1 text-xs font-semibold text-indigo-200">${esc(set.subject || "Chưa phân môn")}</span>
              <span class="text-xs text-slate-400">${questions.length} mục</span>
            </div>
            <h3 class="break-words text-lg font-bold text-white">${esc(set.title || "Bộ đề chưa có tên")}</h3>
            <p class="mt-1 line-clamp-2 text-sm text-slate-400">${esc(set.description || "Chưa có mô tả.")}</p>
          </div>
          <div class="shrink-0 text-2xl">📚</div>
        </div>
        <div class="mt-3 flex flex-wrap gap-2 text-xs text-slate-300">
          <span class="rounded-lg bg-white/5 px-2 py-1">⚡ ${speedCount} câu trắc nghiệm</span>
          <span class="rounded-lg bg-white/5 px-2 py-1">🧩 ${pairCount} cặp ghép</span>
          <span class="rounded-lg bg-white/5 px-2 py-1">${esc(modeLabel(set.mode || "both"))}</span>
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <button data-action="choose-mode" data-set-id="${esc(set.id)}" class="flex-1 rounded-xl bg-indigo-500 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40" ${role ? "" : "disabled"}>Tạo phòng đấu</button>
          <button data-action="preview" data-set-id="${esc(set.id)}" class="rounded-xl border border-white/15 px-3 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10">Xem trước</button>
          <button data-action="delete-set" data-set-id="${esc(set.id)}" class="rounded-xl border border-rose-400/20 px-3 py-2.5 text-sm text-rose-300 hover:bg-rose-500/10" aria-label="Xóa bộ đề">Xóa</button>
        </div>
        <p class="mt-3 text-[11px] text-slate-500">Người nhập: ${esc(createdBy)}</p>
      </article>`;
  }).join("");

  const roomCards = waitingRooms.map((room) => {
    const host = room.hostRole;
    const canJoin = role && role !== host && room.status === "waiting";
    return `
      <article class="flex flex-col gap-3 rounded-xl border border-amber-300/15 bg-amber-300/5 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full bg-amber-300/15 px-2 py-1 text-[11px] font-bold text-amber-200">ĐANG CHỜ</span>
            <span class="text-xs text-slate-500">Phòng ${esc(room.id.slice(0, 7).toUpperCase())}</span>
            <span class="text-xs text-slate-500">${esc(room.subject || "")}</span>
          </div>
          <p class="mt-1 truncate font-semibold text-white">${esc(room.setTitle || "Phòng đấu học tập")}</p>
          <p class="text-xs text-slate-400">${esc(roleName(host))} đang chờ đối thủ · ${esc(modeLabel(room.gameMode))}</p>
        </div>
        <button data-action="join-room" data-room-id="${esc(room.id)}" class="rounded-xl px-4 py-2.5 text-sm font-bold ${canJoin ? "bg-amber-300 text-slate-950 hover:bg-amber-200" : "bg-white/5 text-slate-500"}" ${canJoin ? "" : "disabled"}>Vào thi đấu</button>
      </article>`;
  }).join("");

  const historyCards = recentHistory.map((item) => {
    const winner = item.winnerRole;
    const result = winner ? `Thắng: ${roleNameFromHistory(item, winner)}` : "Kết quả: Hòa";
    const names = `${esc(roleNameFromHistory(item, "nam"))} · ${esc(roleNameFromHistory(item, "ngoc"))}`;
    return `<div class="flex items-center justify-between gap-3 border-b border-white/5 py-2 last:border-0">
      <div class="min-w-0"><p class="truncate text-sm font-medium text-slate-200">${esc(item.setTitle || "Trận đấu")}</p><p class="truncate text-xs text-slate-500">${names} · ${esc(modeLabel(item.gameMode))}</p></div>
      <div class="shrink-0 text-right"><p class="text-xs font-semibold ${winner ? "text-emerald-300" : "text-amber-200"}">${esc(result)}</p><p class="text-xs tabular-nums text-slate-500">${Number(item.scores?.nam || 0)} - ${Number(item.scores?.ngoc || 0)}</p></div>
    </div>`;
  }).join("");

  const filterButtons = FILTERS.map((subject) => `
    <button data-action="filter" data-subject="${esc(subject)}" class="whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition ${filterSubject === subject ? "bg-indigo-500 text-white" : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"}">${esc(subject)}</button>
  `).join("");

  root.innerHTML = `
    <section class="mx-auto w-full max-w-6xl space-y-6 px-3 py-5 text-slate-100 sm:px-5 sm:py-7">
      <header class="overflow-hidden rounded-3xl border border-indigo-300/15 bg-gradient-to-br from-indigo-950 via-slate-900 to-fuchsia-950 p-5 shadow-2xl shadow-indigo-950/20 sm:p-7">
        <div class="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div class="max-w-2xl">
            <div class="mb-2 inline-flex items-center gap-2 rounded-full border border-indigo-200/20 bg-white/5 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-200">🏆 HỌC TẬP · ĐỐI ĐẦU · REALTIME</div>
            <h1 class="text-2xl font-black tracking-tight text-white sm:text-3xl">Đấu trường học tập</h1>
            <p class="mt-2 text-sm leading-6 text-slate-300">Hai người chơi cùng một bộ đề, cùng nhìn thấy diễn biến và cạnh tranh điểm số theo thời gian thực.</p>
            <p class="mt-3 text-xs text-slate-400">Đang đăng nhập vai: <b class="text-indigo-200">${role ? esc(roleName(role)) : "Chưa chọn vai"}</b></p>
          </div>
          <div class="grid grid-cols-2 gap-3 text-center">
            <div class="rounded-2xl border border-white/10 bg-white/5 p-3"><div class="text-2xl">⚡</div><p class="mt-1 text-xs font-semibold text-slate-200">Thi nhanh</p><p class="text-[11px] text-slate-400">15 giây / câu</p></div>
            <div class="rounded-2xl border border-white/10 bg-white/5 p-3"><div class="text-2xl">🧩</div><p class="mt-1 text-xs font-semibold text-slate-200">Ghép cặp</p><p class="text-[11px] text-slate-400">+50 điểm / cặp</p></div>
          </div>
        </div>
      </header>

      ${noticeMarkup()}
      ${!role ? `<div class="rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-sm text-rose-100">Không xác định được <code>state.activeRole</code>. Hãy đặt giá trị là <code>nam</code> hoặc <code>ngoc</code> trước khi tạo/vào phòng.</div>` : ""}

      <section class="space-y-3">
        <div class="flex flex-wrap items-end justify-between gap-2"><div><h2 class="text-xl font-bold text-white">Phòng đang mở</h2><p class="text-sm text-slate-400">Phòng chờ sẽ xuất hiện tức thì trên máy của người còn lại.</p></div><span class="rounded-full bg-amber-300/10 px-3 py-1 text-xs font-semibold text-amber-200">${waitingRooms.length} phòng chờ</span></div>
        <div class="space-y-2">${roomCards || `<div class="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-5 text-center text-sm text-slate-500">Chưa có phòng nào đang chờ. Hãy tạo phòng từ một bộ đề bên dưới.</div>`}</div>
      </section>

      <section class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3"><div><h2 class="text-xl font-bold text-white">Kho bộ đề</h2><p class="text-sm text-slate-400">Nhập bộ đề JSON hoặc chọn một bộ đề có sẵn để thi đấu.</p></div><a href="${sampleJsonDataUri()}" download="mau-bo-de-dau-truong.json" class="rounded-xl border border-indigo-300/20 bg-indigo-400/10 px-3.5 py-2.5 text-sm font-semibold text-indigo-100 hover:bg-indigo-400/20">↓ Tải file JSON mẫu</a></div>
        <div class="flex gap-2 overflow-x-auto pb-1">${filterButtons}</div>
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">${cards || `<div class="col-span-full rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center"><div class="text-3xl">📂</div><p class="mt-2 font-semibold text-slate-200">Chưa có bộ đề ở môn này</p><p class="mt-1 text-sm text-slate-500">Nhập file JSON để tạo bộ đề đầu tiên.</p></div>`}</div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-slate-900/70 p-4 sm:p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 class="text-lg font-bold text-white">Nhập bộ đề bằng JSON</h2><p class="text-xs text-slate-400">Hỗ trợ chọn file trên điện thoại và kéo-thả trên máy tính · tối đa 800 KB</p></div><span class="text-xl">📥</span></div>
        <div data-drop-zone class="rounded-2xl border-2 border-dashed border-indigo-300/25 bg-indigo-400/[0.04] p-5 text-center transition hover:border-indigo-300/50">
          <div class="text-3xl">📄</div><p class="mt-2 font-semibold text-slate-200">Kéo file .json vào đây</p><p class="mt-1 text-xs text-slate-500">Hoặc chọn file từ thiết bị của bạn.</p>
          <button data-action="choose-file" class="mt-4 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-400">Chọn file JSON</button>
          <input id="arena-json-file" type="file" accept=".json,application/json" class="hidden">
        </div>
      </section>

      <section class="rounded-2xl border border-white/10 bg-slate-900/60 p-4 sm:p-5">
        <div class="mb-2 flex items-center justify-between"><h2 class="font-bold text-white">Lịch sử đấu gần đây</h2><span class="text-xs text-slate-500">6 trận gần nhất</span></div>
        ${historyCards || `<p class="py-3 text-sm text-slate-500">Chưa có trận đấu nào được lưu.</p>`}
      </section>
      <p class="pb-3 text-center text-[11px] text-slate-600">Đấu trường sử dụng Firestore để đồng bộ. Không đóng tab trong lúc đang gửi đáp án.</p>
    </section>
    ${renderModal()}`;
}

function roleNameFromHistory(item, role) {
  return item?.playerNames?.[role] || (role === "nam" ? "CaHeoo" : "Tiểu•๑miêu❥");
}

function sampleJsonDataUri() {
  const sample = {
    title: "Bộ đề mẫu - Tiếng Anh",
    subject: "Anh",
    mode: "both",
    description: "Ví dụ gồm câu hỏi trắc nghiệm và cặp từ vựng để thử cả hai chế độ.",
    questions: [
      { id: 1, question: "Choose the correct meaning of 'abundant'.", options: ["Khan hiếm", "Dồi dào", "Nguy hiểm", "Chậm chạp"], answerIndex: 1, term: "abundant", meaning: "dồi dào", explanation: "Abundant có nghĩa là có số lượng lớn, phong phú." },
      { id: 2, question: "Choose the opposite of 'ancient'.", options: ["Modern", "Old", "Historic", "Traditional"], answerIndex: 0, term: "ancient", meaning: "cổ xưa", explanation: "Ancient là cổ xưa; modern là hiện đại." },
      { id: 3, question: "Choose the correct meaning of 'accurate'.", options: ["Chính xác", "Ồn ào", "Rộng rãi", "Bất thường"], answerIndex: 0, term: "accurate", meaning: "chính xác", explanation: "Accurate mô tả điều gì đó đúng và chính xác." },
      { id: 4, question: "Choose the correct meaning of 'improve'.", options: ["Cải thiện", "Từ chối", "Biến mất", "So sánh"], answerIndex: 0, term: "improve", meaning: "cải thiện", explanation: "Improve có nghĩa là làm cho tốt hơn." },
      { id: 5, question: "Choose the correct meaning of 'benefit'.", options: ["Lợi ích", "Thách thức", "Thiệt hại", "Ký ức"], answerIndex: 0, term: "benefit", meaning: "lợi ích", explanation: "Benefit là lợi ích hoặc điều có ích." },
      { id: 6, question: "Choose the correct meaning of 'require'.", options: ["Yêu cầu", "Bảo vệ", "Đề xuất", "Phát triển"], answerIndex: 0, term: "require", meaning: "yêu cầu", explanation: "Require có nghĩa là cần hoặc yêu cầu điều gì đó." }
    ]
  };
  return `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(sample, null, 2))}`;
}

function renderModal() {
  if (!modal) return "";
  if (modal.type === "preview") {
    const set = sets.find((item) => item.id === modal.setId);
    if (!set) return "";
    const questions = (set.questions || []).map((q, index) => `
      <div class="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <p class="text-xs font-bold text-indigo-200">MỤC ${index + 1}</p>
        ${q.question ? `<p class="mt-1 whitespace-pre-wrap text-sm font-semibold text-white">${esc(q.question)}</p>` : ""}
        ${Array.isArray(q.options) && q.options.length ? `<ol class="mt-2 grid gap-1 text-xs text-slate-300 sm:grid-cols-2">${q.options.map((option, i) => `<li>${String.fromCharCode(65 + i)}. ${esc(option)} ${i === q.answerIndex ? `<span class="text-emerald-300">✓</span>` : ""}</li>`).join("")}</ol>` : ""}
        ${q.term || q.meaning ? `<p class="mt-2 text-sm text-slate-300"><span class="text-indigo-200">${esc(q.term || "")}</span> <span class="text-slate-500">↔</span> ${esc(q.meaning || "")}</p>` : ""}
        ${q.explanation ? `<p class="mt-2 text-xs text-slate-400">Giải thích: ${esc(q.explanation)}</p>` : ""}
      </div>`).join("");
    return `<div class="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3" data-modal-backdrop>
      <div class="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl">
        <div class="flex items-start justify-between border-b border-white/10 p-4"><div><h3 class="text-lg font-bold text-white">${esc(set.title)}</h3><p class="mt-1 text-xs text-slate-400">${esc(set.subject)} · ${(set.questions || []).length} mục</p></div><button data-action="close-modal" class="rounded-lg px-3 py-1 text-slate-400 hover:bg-white/10 hover:text-white">✕</button></div>
        <div class="max-h-[68vh] space-y-2 overflow-y-auto p-4">${questions}</div>
      </div>
    </div>`;
  }
  if (modal.type === "choose-mode") {
    const set = sets.find((item) => item.id === modal.setId);
    if (!set) return "";
    const speedAllowed = modeSupports(set, "speed") && (set.mode === "both" || set.mode === "speed" || !set.mode);
    const matchingAllowed = modeSupports(set, "matching") && (set.mode === "both" || set.mode === "matching" || !set.mode);
    return `<div class="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3" data-modal-backdrop>
      <div class="w-full max-w-md rounded-2xl border border-white/10 bg-slate-950 p-5 shadow-2xl">
        <div class="flex items-start justify-between gap-3"><div><p class="text-xs font-bold uppercase tracking-wider text-indigo-300">Chọn luật thi</p><h3 class="mt-1 text-xl font-black text-white">${esc(set.title)}</h3></div><button data-action="close-modal" class="rounded-lg px-3 py-1 text-slate-400 hover:bg-white/10">✕</button></div>
        <div class="mt-5 grid gap-3">
          <button data-action="create-room" data-mode="speed" data-set-id="${esc(set.id)}" class="rounded-xl border border-sky-300/20 bg-sky-400/10 p-4 text-left hover:bg-sky-400/20 ${speedAllowed ? "" : "opacity-40"}" ${speedAllowed ? "" : "disabled"}><span class="text-2xl">⚡</span><p class="mt-2 font-bold text-white">Thi trả lời nhanh</p><p class="mt-1 text-xs text-slate-400">15 giây mỗi câu · đúng sớm được nhiều điểm hơn</p></button>
          <button data-action="create-room" data-mode="matching" data-set-id="${esc(set.id)}" class="rounded-xl border border-fuchsia-300/20 bg-fuchsia-400/10 p-4 text-left hover:bg-fuchsia-400/20 ${matchingAllowed ? "" : "opacity-40"}" ${matchingAllowed ? "" : "disabled"}><span class="text-2xl">🧩</span><p class="mt-2 font-bold text-white">Ghép cặp từ / khái niệm</p><p class="mt-1 text-xs text-slate-400">Mỗi lượt tối đa 6 cặp · ghép đúng được +50 điểm</p></button>
        </div>
        <p class="mt-4 text-[11px] text-slate-500">Chế độ bị khóa khi bộ đề không có đủ dữ liệu tương ứng.</p>
      </div>
    </div>`;
  }
  return "";
}

function handleClick(event) {
  const target = event.target instanceof Element ? event.target.closest("[data-action]") : null;
  if (!target || !root?.contains(target)) return;
  const action = target.dataset.action;
  if (action === "filter") {
    filterSubject = target.dataset.subject || "Tất cả";
    renderLibrary();
  } else if (action === "choose-file") {
    root.querySelector("#arena-json-file")?.click();
  } else if (action === "preview") {
    modal = { type: "preview", setId: target.dataset.setId };
    renderLibrary();
  } else if (action === "close-modal") {
    modal = null;
    renderLibrary();
  } else if (action === "choose-mode") {
    modal = { type: "choose-mode", setId: target.dataset.setId };
    renderLibrary();
  } else if (action === "create-room") {
    createRoom(target.dataset.setId, target.dataset.mode).catch(showAsyncError);
  } else if (action === "join-room") {
    joinWaitingRoom(target.dataset.roomId).catch(showAsyncError);
  } else if (action === "delete-set") {
    deleteQuestionSet(target.dataset.setId).catch(showAsyncError);
  } else if (action === "answer") {
    submitSpeedAnswer(Number(target.dataset.index), Number(target.dataset.questionIndex)).catch(showAsyncError);
  } else if (action === "pick-term") {
    selectMatchItem("term", Number(target.dataset.pairIndex));
  } else if (action === "pick-meaning") {
    selectMatchItem("meaning", Number(target.dataset.pairIndex));
  } else if (action === "leave-room") {
    leaveRoom().catch(showAsyncError);
  } else if (action === "replay") {
    if (roomSet && roomData) createRoom(roomSet.id, roomData.gameMode).catch(showAsyncError);
  } else if (action === "back-library") {
    showLibrary();
  }
}

function handleChange(event) {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.id === "arena-json-file") {
    const file = target.files?.[0];
    if (file) importQuestionSet(file).catch(showAsyncError);
    target.value = "";
  }
}

function handleDragOver(event) {
  const zone = event.target instanceof Element ? event.target.closest("[data-drop-zone]") : null;
  if (zone) event.preventDefault();
}

function handleDrop(event) {
  const zone = event.target instanceof Element ? event.target.closest("[data-drop-zone]") : null;
  if (!zone) return;
  event.preventDefault();
  const file = event.dataTransfer?.files?.[0];
  if (file) importQuestionSet(file).catch(showAsyncError);
}

function showAsyncError(error) {
  console.error("Learning Arena:", error);
  const message = error?.message || "Đã xảy ra lỗi không xác định.";
  if (view === "library") setNotice(message, "error");
  else if (view === "room") {
    matchNotice = message;
    matchNoticeUntil = Date.now() + 4000;
    if (!roomData && root) {
      root.innerHTML = `<section class="mx-auto max-w-xl px-4 py-12 text-center text-slate-100"><div class="text-4xl">⚠️</div><h2 class="mt-3 text-xl font-black">Không thể mở phòng đấu</h2><p class="mt-2 text-sm text-rose-200">${esc(message)}</p><button data-action="back-library" class="mt-6 rounded-xl bg-indigo-500 px-5 py-3 font-bold text-white">Về kho bộ đề</button></section>`;
    } else renderRoom();
  }
}

function readFileText(file) {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không thể đọc file đã chọn."));
    reader.readAsText(file, "UTF-8");
  });
}

function normalizeQuestionSet(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("JSON phải là một đối tượng bộ đề.");
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const subject = typeof raw.subject === "string" ? raw.subject.trim() : "";
  const mode = ["both", "speed", "matching"].includes(raw.mode) ? raw.mode : "both";
  if (!title) throw new Error('Thiếu trường "title".');
  if (!SUBJECTS.includes(subject)) throw new Error(`Trường "subject" phải là một trong: ${SUBJECTS.join(", ")}.`);
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) throw new Error('Trường "questions" phải là mảng có ít nhất một phần tử.');
  if (raw.questions.length > 200) throw new Error("Mỗi bộ đề tối đa 200 mục để tránh vượt giới hạn dung lượng và làm chậm thiết bị.");

  const questions = raw.questions.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const question = typeof item.question === "string" ? item.question.trim() : "";
    const options = Array.isArray(item.options)
      ? item.options.filter((option) => typeof option === "string").map((option) => option.trim()).filter(Boolean).slice(0, 8)
      : [];
    const answerIndex = Number.isInteger(item.answerIndex) ? item.answerIndex : -1;
    const term = typeof item.term === "string" ? item.term.trim() : "";
    const meaning = typeof item.meaning === "string" ? item.meaning.trim() : "";
    const explanation = typeof item.explanation === "string" ? item.explanation.trim() : "";
    const speedValid = question.length > 0 && options.length >= 2 && answerIndex >= 0 && answerIndex < options.length;
    const pairValid = term.length > 0 && meaning.length > 0;
    if (!speedValid && !pairValid) return null;
    return {
      id: typeof item.id === "string" || typeof item.id === "number" ? item.id : index + 1,
      question: speedValid ? question : "",
      options: speedValid ? options : [],
      answerIndex: speedValid ? answerIndex : -1,
      term: pairValid ? term : "",
      meaning: pairValid ? meaning : "",
      explanation
    };
  }).filter(Boolean);

  const speedCount = questions.filter((q) => q.question && q.options.length >= 2 && q.answerIndex >= 0).length;
  const pairCount = questions.filter((q) => q.term && q.meaning).length;
  if (!questions.length) throw new Error("Không tìm thấy câu trắc nghiệm hợp lệ hoặc cặp term/meaning hợp lệ.");
  if ((mode === "speed" || mode === "both") && speedCount < 1) throw new Error('Chế độ thi nhanh cần ít nhất một câu có "question", "options" và "answerIndex" hợp lệ.');
  if ((mode === "matching" || mode === "both") && pairCount < 2) throw new Error('Chế độ ghép cặp cần ít nhất hai mục có đủ "term" và "meaning".');

  const normalized = {
    title: title.slice(0, 120),
    subject,
    mode,
    description: typeof raw.description === "string" ? raw.description.trim().slice(0, 500) : "",
    questions
  };
  const serialized = JSON.stringify(normalized);
  if (new Blob([serialized]).size > 700 * 1024) throw new Error("Nội dung sau chuẩn hóa quá lớn. Hãy chia thành các bộ đề nhỏ hơn.");
  return normalized;
}

async function importQuestionSet(file) {
  if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json") {
    throw new Error("Chỉ chấp nhận file có định dạng .json.");
  }
  if (file.size > MAX_JSON_BYTES) throw new Error("File JSON vượt quá 800 KB. Hãy chia nhỏ bộ đề.");
  setNotice(`Đang kiểm tra và nhập ${file.name}...`, "info");
  const text = await readFileText(file);
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw new Error("File không phải JSON hợp lệ. Hãy kiểm tra dấu phẩy, dấu ngoặc kép và ngoặc nhọn."); }
  const data = normalizeQuestionSet(parsed);
  const role = currentRole();
  const newRef = doc(collection(db, "question_sets"));
  await setDoc(newRef, {
    ...data,
    createdBy: role || "unknown",
    createdAt: serverTimestamp(),
    createdAtMs: Date.now(),
    updatedAt: serverTimestamp()
  });
  setNotice(`Đã nhập bộ đề “${data.title}” vào môn ${data.subject}.`, "success");
}

async function deleteQuestionSet(setId) {
  const set = sets.find((item) => item.id === setId);
  if (!set) return;
  if (!window.confirm(`Xóa bộ đề “${set.title}”? Thao tác này không thể hoàn tác.`)) return;
  const linkedRooms = await getDocs(query(collection(db, "arena_rooms"), where("setId", "==", setId)));
  const activeRoom = linkedRooms.docs.find((item) => ["waiting", "playing"].includes(item.data().status));
  if (activeRoom) throw new Error("Không thể xóa bộ đề đang được một phòng chờ hoặc phòng thi sử dụng.");
  await deleteDoc(doc(db, "question_sets", setId));
  setNotice(`Đã xóa bộ đề “${set.title}”.`, "success");
}

function getSetSpeedQuestions(set) {
  return (set?.questions || []).filter((q) => q.question && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < q.options.length);
}

function getSetPairs(set) {
  return (set?.questions || []).filter((q) => q.term && q.meaning);
}

function matchingRound(roundIndex) {
  const pairs = getSetPairs(roomSet);
  const start = roundIndex * PAIRS_PER_ROUND;
  return pairs.slice(start, start + PAIRS_PER_ROUND).map((question, index) => ({
    pairIndex: start + index,
    term: question.term,
    meaning: question.meaning
  }));
}

async function createRoom(setId, gameMode) {
  const role = currentRole();
  if (!role) throw new Error('Không xác định được vai người chơi. state.activeRole phải là "nam" hoặc "ngoc".');
  const set = sets.find((item) => item.id === setId);
  if (!set) throw new Error("Không tìm thấy bộ đề. Hãy tải lại trang rồi thử lại.");
  if (!modeSupports(set, gameMode)) throw new Error("Bộ đề không có đủ dữ liệu cho chế độ chơi này.");
  if (set.mode && set.mode !== "both" && set.mode !== gameMode) throw new Error("Bộ đề không hỗ trợ chế độ đã chọn.");

  modal = null;
  notice = "";
  const newRoomRef = doc(collection(db, "arena_rooms"));
  const now = Date.now();
  await setDoc(newRoomRef, {
    status: "waiting",
    hostRole: role,
    guestRole: null,
    setId: set.id,
    setTitle: set.title,
    subject: set.subject,
    gameMode,
    currentIndex: 0,
    scores: { nam: 0, ngoc: 0 },
    correctCounts: { nam: 0, ngoc: 0 },
    answers: {},
    matchedPairs: [],
    firstCorrectRole: null,
    phase: "waiting",
    playerNames: { [role]: roleName(role) },
    playerAvatars: { [role]: roleAvatar(role) },
    createdAt: serverTimestamp(),
    createdAtMs: now,
    updatedAt: serverTimestamp(),
    updatedAtMs: now
  });
  await openRoom(newRoomRef.id);
}

async function joinWaitingRoom(id) {
  const role = currentRole();
  if (!role) throw new Error('Không xác định được vai người chơi. state.activeRole phải là "nam" hoặc "ngoc".');
  const roomRef = doc(db, "arena_rooms", id);
  const now = Date.now();
  let joined = false;
  await runTransaction(db, async (transaction) => {
    joined = false;
    const snapshot = await transaction.get(roomRef);
    if (!snapshot.exists()) throw new Error("Phòng không còn tồn tại.");
    const data = snapshot.data();
    if (data.status !== "waiting") throw new Error("Phòng này vừa có người vào hoặc đã đóng.");
    if (data.hostRole === role) throw new Error("Bạn đang là chủ phòng này. Hãy dùng vai người chơi còn lại để tham gia.");
    if (data.guestRole && data.guestRole !== role) throw new Error("Phòng đã đủ người chơi.");
    const phase = data.gameMode === "speed" ? "question" : "matching";
    transaction.update(roomRef, {
      guestRole: role,
      status: "playing",
      phase,
      currentIndex: 0,
      answers: {},
      matchedPairs: [],
      firstCorrectRole: null,
      startedAtMs: now,
      questionDeadlineAt: data.gameMode === "speed" ? now + SPEED_SECONDS * 1000 : null,
      revealUntil: null,
      playerNames: { ...(data.playerNames || {}), [role]: roleName(role) },
      playerAvatars: { ...(data.playerAvatars || {}), [role]: roleAvatar(role) },
      updatedAt: serverTimestamp(),
      updatedAtMs: now
    });
    joined = true;
  });
  if (joined) await openRoom(id);
}

async function openRoom(id) {
  stopSubscriptions();
  stopTimer();
  view = "room";
  roomId = id;
  roomData = null;
  roomSet = null;
  roomSetLoading = true;
  selectedTerm = null;
  selectedMeaning = null;
  matchOrderKey = "";
  matchMeaningOrder = [];
  root.innerHTML = `<div class="mx-auto max-w-4xl px-4 py-10 text-center text-slate-300"><div class="text-3xl">⏳</div><p class="mt-3">Đang kết nối phòng đấu...</p></div>`;

  const roomSnapshot = await getDoc(doc(db, "arena_rooms", id));
  if (!roomSnapshot.exists()) throw new Error("Phòng đấu không còn tồn tại.");
  const data = roomSnapshot.data();
  const setSnapshot = await getDoc(doc(db, "question_sets", data.setId));
  if (!setSnapshot.exists()) throw new Error("Không tìm thấy bộ đề của phòng. Bộ đề có thể đã bị xóa.");
  roomSet = { id: setSnapshot.id, ...setSnapshot.data() };
  roomSetLoading = false;

  const roomRef = doc(db, "arena_rooms", id);
  unsubscribers.push(onSnapshot(roomRef, (snapshot) => {
    if (!snapshot.exists()) {
      roomData = { id, status: "cancelled", finishReason: "missing" };
    } else {
      roomData = { id: snapshot.id, ...snapshot.data() };
    }
    if (roomData.status === "finished") saveHistory(roomData).catch((error) => console.warn("History save failed:", error));
    if (view === "room") renderRoom();
  }, (error) => {
    console.error("arena room listener:", error);
    matchNotice = "Mất kết nối đồng bộ phòng. Hãy kiểm tra mạng và quyền Firestore.";
    matchNoticeUntil = Date.now() + 6000;
    renderRoom();
  }));
  renderRoom();
  tickHandle = setInterval(roomTick, 1000);
}

function speedQuestions() {
  return getSetSpeedQuestions(roomSet);
}

function roleStatus(role, answers) {
  const answer = answers?.[role];
  if (!answer) return "Đang suy nghĩ";
  return answer.correct ? "Đã trả lời đúng" : "Đã trả lời";
}

function playerSummaryCard(role, data) {
  const score = Number(data?.scores?.[role] || 0);
  const correct = Number(data?.correctCounts?.[role] || 0);
  const name = data?.playerNames?.[role] || roleName(role);
  const avatar = data?.playerAvatars?.[role] || roleAvatar(role);
  const avatarHtml = avatar && /^(https?:\/\/|data:image\/)/i.test(avatar)
    ? `<img src="${esc(avatar)}" alt="" class="h-12 w-12 rounded-full border border-white/15 object-cover">`
    : `<div class="grid h-12 w-12 place-items-center rounded-full bg-indigo-400/15 text-xl font-black text-indigo-200">${esc(name.slice(0, 1))}</div>`;
  const isWinner = data?.winnerRole === role;
  return `<div class="rounded-2xl border ${isWinner ? "border-emerald-300/30 bg-emerald-400/10" : "border-white/10 bg-white/[0.03]"} p-4 text-center">
    <div class="mx-auto w-fit">${avatarHtml}</div><p class="mt-2 truncate font-bold text-white">${esc(name)}</p>
    <p class="mt-3 text-3xl font-black tabular-nums text-indigo-200">${score}</p><p class="text-xs text-slate-400">điểm</p>
    <p class="mt-2 text-sm text-slate-300">${correct} câu / cặp đúng</p>
    ${isWinner ? `<span class="mt-2 inline-block rounded-full bg-emerald-300/15 px-3 py-1 text-xs font-bold text-emerald-200">CHIẾN THẮNG</span>` : ""}
  </div>`;
}

function renderRoom() {
  if (!root || view !== "room") return;
  if (!roomData) {
    root.innerHTML = `<div class="mx-auto max-w-4xl px-4 py-10 text-center text-slate-300">Đang tải dữ liệu phòng...</div>`;
    return;
  }
  const role = currentRole();
  const participant = role && (role === roomData.hostRole || role === roomData.guestRole);
  const status = roomData.status;
  if (status === "finished") {
    renderFinishedRoom();
    return;
  }
  if (status === "cancelled" || status === "closed") {
    root.innerHTML = `<section class="mx-auto max-w-xl px-4 py-12 text-center text-slate-100"><div class="text-4xl">🚪</div><h2 class="mt-3 text-2xl font-black">Phòng đấu đã đóng</h2><p class="mt-2 text-sm text-slate-400">${roomData.finishReason === "missing" ? "Phòng không còn tồn tại." : "Chủ phòng đã hủy phòng chờ hoặc trận đấu đã kết thúc."}</p><button data-action="back-library" class="mt-6 rounded-xl bg-indigo-500 px-5 py-3 font-bold text-white">Về kho bộ đề</button></section>`;
    return;
  }
  if (!participant) {
    root.innerHTML = `<section class="mx-auto max-w-xl px-4 py-12 text-center text-slate-100"><div class="text-4xl">🔒</div><h2 class="mt-3 text-2xl font-black">Bạn không thuộc phòng này</h2><p class="mt-2 text-sm text-slate-400">Phòng chỉ dành cho hai vai nam và ngoc đã tham gia.</p><button data-action="back-library" class="mt-6 rounded-xl bg-indigo-500 px-5 py-3 font-bold text-white">Về kho bộ đề</button></section>`;
    return;
  }

  const players = `<div class="grid grid-cols-2 gap-2 sm:gap-3">
    <div class="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">${avatarMarkup(roomData.hostRole, "h-9 w-9")}<div class="min-w-0"><p class="truncate text-xs font-bold text-white">${esc(roomData.playerNames?.[roomData.hostRole] || roleName(roomData.hostRole))}</p><p class="text-[10px] text-slate-500">Chủ phòng</p></div></div>
    <div class="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">${roomData.guestRole ? avatarMarkup(roomData.guestRole, "h-9 w-9") : `<div class="grid h-9 w-9 place-items-center rounded-full bg-white/5 text-slate-500">?</div>`}<div class="min-w-0"><p class="truncate text-xs font-bold text-white">${roomData.guestRole ? esc(roomData.playerNames?.[roomData.guestRole] || roleName(roomData.guestRole)) : "Đang chờ..."}</p><p class="text-[10px] text-slate-500">Đối thủ</p></div></div>
  </div>`;

  const content = status === "waiting"
    ? renderWaitingContent()
    : roomData.gameMode === "speed" ? renderSpeedGame() : renderMatchingGame();

  root.innerHTML = `<section class="mx-auto w-full max-w-4xl space-y-4 px-3 py-5 text-slate-100 sm:px-5 sm:py-7">
    <header class="rounded-2xl border border-white/10 bg-slate-900/80 p-4 sm:p-5">
      <div class="flex flex-wrap items-start justify-between gap-3"><div><p class="text-xs font-bold tracking-widest text-indigo-300">ĐẤU TRƯỜNG REALTIME</p><h1 class="mt-1 text-xl font-black text-white sm:text-2xl">${esc(roomData.setTitle || roomSet?.title || "Trận đấu học tập")}</h1><p class="mt-1 text-xs text-slate-400">${esc(roomData.subject || roomSet?.subject || "")} · ${esc(modeLabel(roomData.gameMode))} · Phòng ${esc(roomId.slice(0, 7).toUpperCase())}</p></div><button data-action="leave-room" class="rounded-xl border border-rose-400/20 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/10">Rời phòng</button></div>
      <div class="mt-4">${players}</div>
    </header>
    ${matchNotice && Date.now() < matchNoticeUntil ? `<div class="rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">${esc(matchNotice)}</div>` : ""}
    ${content}
    <div class="text-center text-[11px] text-slate-600">Không tải lại trang khi trận đấu đang diễn ra. Trạng thái được đồng bộ qua Firestore.</div>
  </section>`;
}

function renderWaitingContent() {
  const role = currentRole();
  const isHost = role === roomData.hostRole;
  return `<section class="rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-6 text-center">
    <div class="text-4xl">${isHost ? "🕰️" : "⌛"}</div>
    <h2 class="mt-3 text-xl font-black text-white">${isHost ? "Đang chờ đối thủ vào phòng" : "Phòng đang chờ người chơi"}</h2>
    <p class="mt-2 text-sm text-slate-400">${isHost ? "Mở tài khoản/vai người chơi còn lại trên thiết bị kia. Phòng sẽ tự xuất hiện trong mục Phòng đang mở." : "Hãy quay về danh sách phòng và tham gia bằng vai người chơi còn lại."}</p>
    <div class="mx-auto mt-4 max-w-xs rounded-xl border border-white/10 bg-black/20 p-3"><p class="text-[10px] uppercase tracking-wider text-slate-500">Mã phòng</p><p class="mt-1 select-all font-mono text-2xl font-black tracking-[0.2em] text-amber-200">${esc(roomId.slice(0, 8).toUpperCase())}</p></div>
    <div class="mt-4 inline-flex items-center gap-2 text-xs text-amber-200"><span class="h-2 w-2 animate-pulse rounded-full bg-amber-300"></span>Đang đồng bộ danh sách người chơi...</div>
  </section>`;
}

function renderSpeedGame() {
  const questions = speedQuestions();
  const index = Number(roomData.currentIndex || 0);
  const q = questions[index];
  if (!q) return `<div class="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-5 text-sm text-rose-100">Bộ đề không còn câu trắc nghiệm hợp lệ. Hãy rời phòng và chọn bộ đề khác.</div>`;
  const role = currentRole();
  const answers = roomData.answers || {};
  const myAnswer = answers[role];
  const isReveal = roomData.phase === "reveal";
  const deadline = Number(roomData.questionDeadlineAt || 0);
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const options = q.options.map((option, optionIndex) => {
    let style = "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-indigo-400/10 hover:border-indigo-300/30";
    if (myAnswer && !isReveal) style = optionIndex === myAnswer.choice ? "border-indigo-300/40 bg-indigo-400/15 text-white" : "border-white/5 bg-white/[0.02] text-slate-500";
    if (isReveal && optionIndex === q.answerIndex) style = "border-emerald-300/40 bg-emerald-400/15 text-emerald-100";
    else if (isReveal && myAnswer?.choice === optionIndex && !myAnswer.correct) style = "border-rose-300/40 bg-rose-400/10 text-rose-100";
    const disabled = !!myAnswer || isReveal || roomData.phase !== "question";
    return `<button data-action="answer" data-index="${optionIndex}" data-question-index="${index}" class="flex min-h-14 items-center gap-3 rounded-xl border p-3 text-left text-sm transition ${style}" ${disabled ? "disabled" : ""}><span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-black/20 text-xs font-black">${String.fromCharCode(65 + optionIndex)}</span><span>${esc(option)}</span>${isReveal && optionIndex === q.answerIndex ? `<span class="ml-auto text-emerald-300">✓</span>` : ""}</button>`;
  }).join("");
  const statusText = roomData.phase === "reveal"
    ? "Đáp án chính xác"
    : myAnswer ? (myAnswer.correct ? "Bạn đã trả lời đúng. Chờ đối thủ..." : "Bạn đã trả lời. Chờ đối thủ...")
      : "Chọn một đáp án trước khi hết giờ.";
  return `<section class="rounded-2xl border border-white/10 bg-slate-900/80 p-4 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3"><div><span class="rounded-full bg-sky-300/10 px-3 py-1 text-xs font-bold text-sky-200">⚡ THI TRẢ LỜI NHANH</span><p class="mt-2 text-xs text-slate-500">Câu ${index + 1} / ${questions.length}</p></div><div class="min-w-24 rounded-xl border border-sky-300/20 bg-sky-300/10 px-4 py-2 text-center"><p class="text-[10px] uppercase text-sky-200/70">${isReveal ? "Chuyển câu" : "Thời gian"}</p><p data-arena-timer class="text-2xl font-black tabular-nums text-sky-100">${isReveal ? Math.max(0, Math.ceil((Number(roomData.revealUntil || 0) - Date.now()) / 1000)) : `00:${String(seconds).padStart(2, "0")}`}</p></div></div>
    <div class="mt-5 rounded-2xl bg-gradient-to-br from-indigo-500/10 to-fuchsia-500/5 p-4 sm:p-5"><p class="text-[10px] font-bold tracking-widest text-indigo-200">CÂU HỎI</p><h2 class="mt-2 whitespace-pre-wrap text-lg font-bold leading-relaxed text-white sm:text-xl">${esc(q.question)}</h2></div>
    <div class="mt-4 grid gap-2 sm:grid-cols-2">${options}</div>
    <p class="mt-4 text-center text-sm text-slate-400">${esc(statusText)}</p>
    <div class="mt-4 grid grid-cols-2 gap-2">${["nam", "ngoc"].map((r) => `<div class="rounded-xl bg-white/[0.03] p-3 text-center"><p class="truncate text-xs font-semibold text-slate-300">${esc(roomData.playerNames?.[r] || roleName(r))}</p><p class="mt-1 text-xs ${answers[r] ? (answers[r].correct ? "text-emerald-300" : "text-amber-200") : "text-slate-500"}">${esc(roleStatus(r, answers))}</p><p class="mt-1 text-sm font-black tabular-nums text-indigo-200">${Number(roomData.scores?.[r] || 0)} điểm</p></div>`).join("")}</div>
    ${isReveal ? `<div class="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-4"><p class="font-bold text-emerald-200">Đáp án: ${String.fromCharCode(65 + q.answerIndex)}. ${esc(q.options[q.answerIndex])}</p>${q.explanation ? `<p class="mt-2 text-sm leading-6 text-emerald-50/80">${esc(q.explanation)}</p>` : ""}</div>` : ""}
  </section>`;
}

function renderMatchingGame() {
  const roundIndex = Number(roomData.currentIndex || 0);
  const round = matchingRound(roundIndex);
  if (!round.length) return `<div class="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-5 text-sm text-rose-100">Bộ đề không còn cặp ghép hợp lệ. Hãy rời phòng và chọn bộ đề khác.</div>`;
  const matched = new Set((roomData.matchedPairs || []).map(Number));
  const roundComplete = round.every((pair) => matched.has(pair.pairIndex));
  const key = `${roomId}:${roundIndex}`;
  if (matchOrderKey !== key) {
    matchOrderKey = key;
    matchMeaningOrder = round.map((pair) => pair.pairIndex);
    for (let i = matchMeaningOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [matchMeaningOrder[i], matchMeaningOrder[j]] = [matchMeaningOrder[j], matchMeaningOrder[i]];
    }
    selectedTerm = null;
    selectedMeaning = null;
  }
  const termButtons = round.map((pair) => {
    const done = matched.has(pair.pairIndex);
    const selected = selectedTerm === pair.pairIndex;
    return `<button data-action="pick-term" data-pair-index="${pair.pairIndex}" class="min-h-14 rounded-xl border px-3 py-3 text-left text-sm font-semibold transition ${done ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200 opacity-70" : selected ? "border-indigo-300/50 bg-indigo-400/20 text-white" : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-indigo-300/30 hover:bg-white/[0.07]"}" ${done ? "disabled" : ""}>${done ? "✓ " : ""}${esc(pair.term)}</button>`;
  }).join("");
  const meaningButtons = matchMeaningOrder.map((pairIndex) => {
    const pair = round.find((item) => item.pairIndex === pairIndex);
    if (!pair) return "";
    const done = matched.has(pairIndex);
    const selected = selectedMeaning === pairIndex;
    return `<button data-action="pick-meaning" data-pair-index="${pairIndex}" class="min-h-14 rounded-xl border px-3 py-3 text-left text-sm transition ${done ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200 opacity-70" : selected ? "border-fuchsia-300/50 bg-fuchsia-400/20 text-white" : "border-white/10 bg-white/[0.04] text-slate-200 hover:border-fuchsia-300/30 hover:bg-white/[0.07]"}" ${done ? "disabled" : ""}>${done ? "✓ " : ""}${esc(pair.meaning)}</button>`;
  }).join("");
  const totalPairs = getSetPairs(roomSet).length;
  const completedPairs = matched.size;
  const elapsed = Math.max(0, Math.floor((Date.now() - Number(roomData.startedAtMs || Date.now())) / 1000));
  return `<section class="rounded-2xl border border-white/10 bg-slate-900/80 p-4 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3"><div><span class="rounded-full bg-fuchsia-300/10 px-3 py-1 text-xs font-bold text-fuchsia-200">🧩 GHÉP CẶP</span><p class="mt-2 text-xs text-slate-500">Lượt ${roundIndex + 1} / ${Math.ceil(totalPairs / PAIRS_PER_ROUND)}</p></div><div class="rounded-xl border border-fuchsia-300/20 bg-fuchsia-300/10 px-4 py-2 text-center"><p class="text-[10px] uppercase text-fuchsia-200/70">Thời gian</p><p data-arena-timer class="text-2xl font-black tabular-nums text-fuchsia-100">${formatClock(elapsed)}</p></div></div>
    <div class="mt-4 flex items-center justify-between gap-3 text-xs text-slate-400"><span>Chọn một mục bên trái rồi ghép với nghĩa bên phải.</span><b class="shrink-0 text-emerald-200">${completedPairs} / ${totalPairs} cặp</b></div>
    <div class="mt-2 h-2 overflow-hidden rounded-full bg-white/5"><div class="h-full rounded-full bg-gradient-to-r from-indigo-400 to-fuchsia-400" style="width:${Math.min(100, totalPairs ? completedPairs / totalPairs * 100 : 0)}%"></div></div>
    <div class="mt-5 grid grid-cols-2 gap-3"><div><p class="mb-2 text-center text-xs font-bold uppercase tracking-wider text-indigo-200">Từ / Công thức</p><div class="grid gap-2">${termButtons}</div></div><div><p class="mb-2 text-center text-xs font-bold uppercase tracking-wider text-fuchsia-200">Nghĩa / Tên gọi</p><div class="grid gap-2">${meaningButtons}</div></div></div>
    <div class="mt-4 grid grid-cols-2 gap-2">${["nam", "ngoc"].map((r) => `<div class="rounded-xl bg-white/[0.03] p-3 text-center"><p class="truncate text-xs font-semibold text-slate-300">${esc(roomData.playerNames?.[r] || roleName(r))}</p><p class="mt-1 text-lg font-black tabular-nums text-indigo-200">${Number(roomData.scores?.[r] || 0)} điểm</p><p class="text-[11px] text-slate-500">${Number(roomData.correctCounts?.[r] || 0)} cặp đúng</p></div>`).join("")}</div>
    ${matchNotice && Date.now() < matchNoticeUntil ? `<p class="mt-3 text-center text-sm text-amber-200">${esc(matchNotice)}</p>` : ""}
    ${roundComplete ? `<p class="mt-4 text-center text-sm font-semibold text-emerald-200">Hoàn thành lượt! Đang đồng bộ lượt tiếp theo...</p>` : ""}
    <p class="mt-3 text-center text-[11px] text-slate-500">Mỗi cặp chỉ được ghi nhận một lần trên cả hai máy. Ghép đúng: +50 điểm.</p>
  </section>`;
}

function formatClock(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderFinishedRoom() {
  const winner = roomData.winnerRole;
  const draw = !winner;
  const left = roleNameFromHistory(roomData, "nam");
  const right = roleNameFromHistory(roomData, "ngoc");
  const finishReason = roomData.finishReason === "player_left"
    ? `${roleNameFromHistory(roomData, roomData.leavingRole)} đã rời trận.`
    : "Tất cả nội dung thi đấu đã hoàn thành.";
  const duration = roomData.startedAtMs && roomData.finishedAtMs
    ? formatClock(Math.max(0, Math.floor((roomData.finishedAtMs - roomData.startedAtMs) / 1000)))
    : "--:--";
  root.innerHTML = `<section class="mx-auto w-full max-w-3xl space-y-5 px-3 py-7 text-slate-100 sm:px-5">
    <div class="rounded-3xl border border-indigo-300/15 bg-gradient-to-br from-indigo-950 via-slate-900 to-fuchsia-950 p-6 text-center sm:p-8"><div class="text-5xl">${draw ? "🤝" : "🏆"}</div><p class="mt-3 text-xs font-bold tracking-[0.25em] text-indigo-200">TRẬN ĐẤU KẾT THÚC</p><h1 class="mt-2 text-3xl font-black text-white">${draw ? "Kết quả hòa!" : `Chiến thắng thuộc về ${esc(roleNameFromHistory(roomData, winner))}!`}</h1><p class="mt-2 text-sm text-slate-300">${esc(finishReason)}</p><p class="mt-2 text-xs text-slate-500">${esc(roomData.setTitle || "Bộ đề")} · ${esc(modeLabel(roomData.gameMode))} · ${duration}</p></div>
    <div class="grid grid-cols-2 gap-3">${playerSummaryCard("nam", roomData)}${playerSummaryCard("ngoc", roomData)}</div>
    <div class="rounded-2xl border border-white/10 bg-slate-900/70 p-4"><h2 class="font-bold text-white">Bảng xếp hạng</h2><div class="mt-3 space-y-2"><div class="flex items-center justify-between rounded-xl bg-white/[0.03] p-3"><span class="text-sm text-slate-200">1. ${esc(left)}</span><b class="tabular-nums text-indigo-200">${Number(roomData.scores?.nam || 0)} điểm</b></div><div class="flex items-center justify-between rounded-xl bg-white/[0.03] p-3"><span class="text-sm text-slate-200">2. ${esc(right)}</span><b class="tabular-nums text-indigo-200">${Number(roomData.scores?.ngoc || 0)} điểm</b></div></div><p class="mt-3 text-xs text-slate-500">Lịch sử trận đấu được lưu tại collection <code>arena_history</code>.</p></div>
    <div class="flex flex-col gap-2 sm:flex-row"><button data-action="replay" class="flex-1 rounded-xl bg-indigo-500 px-5 py-3 font-bold text-white hover:bg-indigo-400">↻ Chơi lại</button><button data-action="leave-room" class="rounded-xl border border-white/15 px-5 py-3 font-semibold text-slate-200 hover:bg-white/10">Rời phòng</button></div>
  </section>`;
}

function roomTick() {
  if (view !== "room" || !roomData) return;
  const timer = root?.querySelector("[data-arena-timer]");
  if (timer && roomData.status === "playing") {
    if (roomData.gameMode === "speed") {
      const seconds = roomData.phase === "reveal"
        ? Math.max(0, Math.ceil((Number(roomData.revealUntil || 0) - Date.now()) / 1000))
        : Math.max(0, Math.ceil((Number(roomData.questionDeadlineAt || 0) - Date.now()) / 1000));
      timer.textContent = roomData.phase === "reveal" ? String(seconds) : `00:${String(seconds).padStart(2, "0")}`;
      progressSpeedRoom().catch((error) => console.warn("Speed progression:", error));
    } else {
      const elapsed = Math.max(0, Math.floor((Date.now() - Number(roomData.startedAtMs || Date.now())) / 1000));
      timer.textContent = formatClock(elapsed);
    }
  }
  if (matchNotice && Date.now() >= matchNoticeUntil) {
    matchNotice = "";
    if (view === "room") renderRoom();
  }
}

function finishPatch(data, now, reason = "completed", leavingRole = null) {
  const namScore = Number(data.scores?.nam || 0);
  const ngocScore = Number(data.scores?.ngoc || 0);
  const winnerRole = namScore > ngocScore ? "nam" : ngocScore > namScore ? "ngoc" : null;
  const forfeitWinner = leavingRole ? (leavingRole === "nam" ? "ngoc" : "nam") : winnerRole;
  return {
    status: "finished",
    phase: "finished",
    winnerRole: reason === "player_left" ? forfeitWinner : winnerRole,
    finishReason: reason,
    leavingRole,
    finishedAt: serverTimestamp(),
    finishedAtMs: now,
    updatedAt: serverTimestamp(),
    updatedAtMs: now
  };
}

async function progressSpeedRoom() {
  if (progressBusy || !roomId || !roomSet || view !== "room") return;
  progressBusy = true;
  try {
    const ref = doc(db, "arena_rooms", roomId);
    const questions = speedQuestions();
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      if (data.status !== "playing" || data.gameMode !== "speed") return;
      const now = Date.now();
      const answers = data.answers || {};
      const bothAnswered = !!answers.nam && !!answers.ngoc;
      if (data.phase === "question" && (bothAnswered || now >= Number(data.questionDeadlineAt || 0))) {
        transaction.update(ref, {
          phase: "reveal",
          revealUntil: now + REVEAL_MS,
          updatedAt: serverTimestamp(),
          updatedAtMs: now
        });
      } else if (data.phase === "reveal" && now >= Number(data.revealUntil || 0)) {
        const nextIndex = Number(data.currentIndex || 0) + 1;
        if (nextIndex >= questions.length) {
          transaction.update(ref, finishPatch(data, now));
        } else {
          transaction.update(ref, {
            currentIndex: nextIndex,
            phase: "question",
            answers: {},
            firstCorrectRole: null,
            questionDeadlineAt: now + SPEED_SECONDS * 1000,
            revealUntil: null,
            updatedAt: serverTimestamp(),
            updatedAtMs: now
          });
        }
      }
    });
  } finally {
    progressBusy = false;
  }
}

async function submitSpeedAnswer(choiceIndex, questionIndex) {
  const role = currentRole();
  if (!role || !roomId || !roomData || roomData.gameMode !== "speed") return;
  const questions = speedQuestions();
  const question = questions[questionIndex];
  if (!question || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.options.length) return;
  const ref = doc(db, "arena_rooms", roomId);
  const now = Date.now();
  let submitted = false;
  await runTransaction(db, async (transaction) => {
    submitted = false;
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    if (data.status !== "playing" || data.phase !== "question" || Number(data.currentIndex) !== questionIndex) return;
    if (now >= Number(data.questionDeadlineAt || 0) || data.answers?.[role]) return;
    const correct = choiceIndex === question.answerIndex;
    let points = 0;
    let firstCorrectRole = data.firstCorrectRole || null;
    if (correct) {
      if (!firstCorrectRole) {
        firstCorrectRole = role;
        const timeLeft = Math.max(0, Number(data.questionDeadlineAt || now) - now);
        const speedBonus = Math.min(30, Math.floor(timeLeft / 500));
        points = 100 + speedBonus;
      } else {
        points = 60;
      }
    }
    const answers = { ...(data.answers || {}), [role]: { choice: choiceIndex, correct, points, answeredAtMs: now } };
    const scores = { nam: Number(data.scores?.nam || 0), ngoc: Number(data.scores?.ngoc || 0) };
    const correctCounts = { nam: Number(data.correctCounts?.nam || 0), ngoc: Number(data.correctCounts?.ngoc || 0) };
    scores[role] += points;
    if (correct) correctCounts[role] += 1;
    transaction.update(ref, {
      answers,
      scores,
      correctCounts,
      firstCorrectRole,
      updatedAt: serverTimestamp(),
      updatedAtMs: now
    });
    submitted = true;
  });
  if (!submitted) {
    matchNotice = "Câu này đã được trả lời hoặc thời gian đã hết.";
    matchNoticeUntil = Date.now() + 1800;
    renderRoom();
  }
}

function selectMatchItem(type, pairIndex) {
  if (!roomData || roomData.status !== "playing" || roomData.gameMode !== "matching") return;
  if ((roomData.matchedPairs || []).map(Number).includes(pairIndex)) return;
  const locked = new Set((roomData.matchedPairs || []).map(Number));
  if (selectedTerm !== null && locked.has(selectedTerm)) selectedTerm = null;
  if (selectedMeaning !== null && locked.has(selectedMeaning)) selectedMeaning = null;
  if (type === "term") selectedTerm = pairIndex;
  else selectedMeaning = pairIndex;
  if (selectedTerm !== null && selectedMeaning !== null) {
    const term = selectedTerm;
    const meaning = selectedMeaning;
    selectedTerm = null;
    selectedMeaning = null;
    submitMatchingPair(term, meaning).catch(showAsyncError);
  } else {
    renderRoom();
  }
}

async function submitMatchingPair(termIndex, meaningIndex) {
  const role = currentRole();
  if (!role || !roomId || !roomData || termIndex !== meaningIndex) {
    matchNotice = "Chưa đúng cặp, hãy thử lại.";
    matchNoticeUntil = Date.now() + 1400;
    renderRoom();
    return;
  }
  const allPairs = getSetPairs(roomSet);
  if (!allPairs[termIndex]) return;
  const roundIndex = Number(roomData.currentIndex || 0);
  const roundItems = matchingRound(roundIndex);
  if (!roundItems.some((item) => item.pairIndex === termIndex)) return;
  const ref = doc(db, "arena_rooms", roomId);
  const now = Date.now();
  let matched = false;
  await runTransaction(db, async (transaction) => {
    matched = false;
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    if (data.status !== "playing" || data.gameMode !== "matching" || Number(data.currentIndex) !== roundIndex) return;
    const existing = (data.matchedPairs || []).map(Number);
    if (existing.includes(termIndex)) return;
    const updatedPairs = [...existing, termIndex];
    const scores = { nam: Number(data.scores?.nam || 0), ngoc: Number(data.scores?.ngoc || 0) };
    const correctCounts = { nam: Number(data.correctCounts?.nam || 0), ngoc: Number(data.correctCounts?.ngoc || 0) };
    scores[role] += 50;
    correctCounts[role] += 1;
    const roundComplete = roundItems.every((item) => updatedPairs.includes(item.pairIndex));
    const allComplete = updatedPairs.length >= allPairs.length;
    const update = {
      matchedPairs: updatedPairs,
      scores,
      correctCounts,
      updatedAt: serverTimestamp(),
      updatedAtMs: now
    };
    if (allComplete) {
      const tempData = { ...data, scores };
      Object.assign(update, finishPatch(tempData, now));
    } else if (roundComplete) {
      update.currentIndex = roundIndex + 1;
    }
    transaction.update(ref, update);
    matched = true;
  });
  matchNotice = matched ? "Ghép đúng! +50 điểm." : "Cặp này vừa được đối thủ ghép hoặc lượt đã thay đổi.";
  matchNoticeUntil = Date.now() + 1500;
  if (view === "room") renderRoom();
}

async function leaveRoom() {
  const role = currentRole();
  if (!roomId) return showLibrary();
  const id = roomId;
  const ref = doc(db, "arena_rooms", id);
  const now = Date.now();
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    if (data.status === "waiting" && data.hostRole === role) {
      transaction.update(ref, {
        status: "cancelled",
        finishReason: "host_cancelled",
        updatedAt: serverTimestamp(),
        updatedAtMs: now
      });
    } else if (data.status === "playing" && (data.hostRole === role || data.guestRole === role)) {
      transaction.update(ref, finishPatch(data, now, "player_left", role));
    }
  });
  const finalSnapshot = await getDoc(ref);
  if (finalSnapshot.exists() && finalSnapshot.data().status === "finished") {
    await saveHistory({ id, ...finalSnapshot.data() });
  }
  showLibrary();
}

async function saveHistory(data) {
  if (!data?.id || historyWritten.has(data.id) || historyWriting.has(data.id)) return;
  historyWriting.add(data.id);
  try {
    const historyRef = doc(db, "arena_history", data.id);
    await setDoc(historyRef, {
      roomId: data.id,
      setId: data.setId || "",
      setTitle: data.setTitle || "Bộ đề",
      subject: data.subject || "",
      gameMode: data.gameMode || "speed",
      hostRole: data.hostRole || null,
      guestRole: data.guestRole || null,
      playerNames: data.playerNames || {},
      scores: data.scores || { nam: 0, ngoc: 0 },
      correctCounts: data.correctCounts || { nam: 0, ngoc: 0 },
      winnerRole: data.winnerRole || null,
      finishReason: data.finishReason || "completed",
      startedAtMs: Number(data.startedAtMs || data.createdAtMs || 0),
      finishedAtMs: Number(data.finishedAtMs || Date.now()),
      createdAt: serverTimestamp()
    }, { merge: true });
    historyWritten.add(data.id);
  } finally {
    historyWriting.delete(data.id);
  }
}

function showLibrary() {
  if (!root) return;
  stopSubscriptions();
  stopTimer();
  view = "library";
  roomId = null;
  roomData = null;
  roomSet = null;
  roomSetLoading = false;
  modal = null;
  selectedTerm = null;
  selectedMeaning = null;
  matchNotice = "";
  notice = "";
  renderLibrary();
  subscribeLibrary();
}
