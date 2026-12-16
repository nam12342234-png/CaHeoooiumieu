/*
 * Learning Arena - 2-player realtime duel (Pastel Anime Glass Theme)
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
let arenaScreenElement = null;
let fullscreenFallback = false;
let answerDrafts = Object.create(null);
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
let soloMode = false;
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
    return `<img src="${esc(avatar)}" alt="" class="${size} rounded-full object-cover border-2 border-indigo-200 shadow-xs">`;
  }
  const initial = esc(roleName(role).trim().slice(0, 1) || (role === "nam" ? "N" : "M"));
  return `<div class="${size} rounded-full grid place-items-center bg-indigo-100 text-indigo-700 font-extrabold border border-indigo-200">${initial}</div>`;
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

/**
 * Keep the route marker as a direct child of #app-main for every Arena view.
 * Mobile CSS and renderMain() use this marker to preserve the Arena route.
 * Replacing #app-main contents without this wrapper makes the router remount
 * the Arena during create/join/solo flows and hides sibling dialogs on mobile.
 */
function renderArenaScreen(content, className = "space-y-4") {
  if (!root) return;
  // Reuse the same screen element. Replacing the element itself would exit the
  // browser Fullscreen API whenever Firestore emits a realtime render.
  let screen = arenaScreenElement;
  if (!screen || !screen.isConnected || screen.parentElement !== root) {
    screen = root.querySelector("#arena-screen-root");
  }
  if (!screen) {
    root.innerHTML = '<section id="arena-screen-root" class="mobile-arena-screen"></section>';
    screen = root.querySelector("#arena-screen-root");
  }
  arenaScreenElement = screen;
  const isFallback = fullscreenFallback || screen.classList.contains("arena-fullscreen-fallback");
  screen.className = `mobile-arena-screen ${className}${isFallback ? " arena-fullscreen-fallback" : ""}`;
  const toolbar = view === "room" ? `<div class="arena-fullscreen-toolbar" data-arena-fullscreen-toolbar>
    <div class="min-w-0"><span class="text-xs font-extrabold text-indigo-800">⚔️ ĐẤU TRƯỜNG</span><span class="ml-2 hidden text-[11px] font-semibold text-slate-500 sm:inline">Tập trung toàn màn hình</span></div>
    <div class="flex shrink-0 items-center gap-2">
      <button data-action="arena-fullscreen" type="button" class="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm">⛶ Toàn màn hình</button>
      <button data-action="arena-minimize" type="button" class="hidden rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-extrabold text-indigo-700">↙ Thu nhỏ</button>
      <button data-action="arena-exit" type="button" class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700">✕ Thoát</button>
    </div>
  </div>` : "";
  screen.innerHTML = `${toolbar}${content}`;
  updateArenaFullscreenButtons();
}

function bindRootEvents() {
  if (!root || boundHandlers) return;
  root.addEventListener("click", handleClick);
  root.addEventListener("change", handleChange);
  root.addEventListener("dragover", handleDragOver);
  root.addEventListener("drop", handleDrop);
  root.addEventListener("input", handleInput);
  document.addEventListener("fullscreenchange", updateArenaFullscreenButtons);
  document.addEventListener("keydown", handleArenaKeydown);
  boundHandlers = true;
}

function unbindRootEvents() {
  if (!root || !boundHandlers) return;
  root.removeEventListener("click", handleClick);
  root.removeEventListener("change", handleChange);
  root.removeEventListener("dragover", handleDragOver);
  root.removeEventListener("drop", handleDrop);
  root.removeEventListener("input", handleInput);
  document.removeEventListener("fullscreenchange", updateArenaFullscreenButtons);
  document.removeEventListener("keydown", handleArenaKeydown);
  boundHandlers = false;
}

/** Call this before the app replaces #app-main with another page. */
export function disposeArena() {
  stopSubscriptions();
  stopTimer();
  unbindRootEvents();
  exitArenaFullscreen(false);
  arenaScreenElement = null;
  answerDrafts = Object.create(null);
  root = null;
  view = "idle";
  roomId = null;
  roomData = null;
  roomSet = null;
  modal = null;
  selectedTerm = null;
  selectedMeaning = null;
  progressBusy = false;
  soloMode = false;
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

/** Lightweight global watcher used by the mobile navigation badge. */
export function watchWaitingRoomCount(onCount) {
  const roomsQuery = query(collection(db, "arena_rooms"), where("status", "==", "waiting"));
  return onSnapshot(roomsQuery, (snapshot) => {
    if (typeof onCount === "function") onCount(snapshot.size);
  }, (error) => {
    console.warn("Không thể cập nhật số phòng chờ:", error);
    if (typeof onCount === "function") onCount(0);
  });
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
  if (mode === "streak") return "Đua streak";
  return "Chế độ đấu trường";
}

function modeSupports(set, mode) {
  const questions = mode === "matching" ? getSetPairs(set) : getSetSpeedQuestions(set);
  if (mode === "speed" || mode === "streak") return questions.length > 0;
  if (mode === "matching") return questions.length >= 2;
  return false;
}

function setAllowsGameMode(set, mode) {
  if (!set?.mode || set.mode === "both") return true;
  if (mode === "streak") return set.mode === "speed";
  return set.mode === mode;
}

function shuffledIndices(total, count) {
  const values = Array.from({ length: Math.max(0, total) }, (_, index) => index);
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values.slice(0, Math.max(0, Math.min(total, count)));
}

function renderQuestionCountPicker(mode, available) {
  const value = Math.max(1, Math.min(available, Number(modal?.counts?.[mode] || Math.min(10, available))));
  const quick = [5, 10, 15, 20].filter((n) => n <= available);
  return `
    <div class="mt-3 rounded-xl border border-slate-200 bg-white/80 p-3">
      <div class="flex items-center justify-between gap-2">
        <label for="arena-question-count-${mode}" class="text-xs font-bold text-slate-700">Số ${mode === "matching" ? "cặp ghép" : "câu hỏi"}</label>
        <span class="text-[11px] text-slate-400">Tối đa ${available}</span>
      </div>
      <div class="mt-2 flex flex-wrap gap-1.5">
        ${quick.map((n) => `<button type="button" data-action="set-question-count" data-mode="${mode}" data-count="${n}" class="rounded-lg border px-2.5 py-1 text-[11px] font-bold ${value === n ? "border-indigo-500 bg-indigo-600 text-white" : "border-indigo-100 bg-indigo-50 text-indigo-700"}">${n}</button>`).join("")}
      </div>
      <input id="arena-question-count-${mode}" data-count-mode="${mode}" type="number" min="1" max="${available}" step="1" value="${value}" inputmode="numeric" class="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-800" aria-label="Số lượng câu hỏi">
      <p class="mt-1 text-[10px] text-slate-400">Có thể nhập số tùy chỉnh. Số lượng tự giới hạn theo kho câu hỏi.</p>
    </div>`;
}

function noticeMarkup() {
  if (!notice) return "";
  const style = noticeKind === "error"
    ? "border-rose-200 bg-rose-50 text-rose-800"
    : noticeKind === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : "border-indigo-200 bg-indigo-50 text-indigo-800";
  return `<div class="rounded-2xl border ${style} px-4 py-3 text-sm font-medium shadow-xs">${esc(notice)}</div>`;
}

function renderLibrary() {
  if (!root || view !== "library") return;
  arenaScreenElement = null;
  const role = currentRole();
  const cards = filteredSets().map((set) => {
    const questions = Array.isArray(set.questions) ? set.questions : [];
    const speedCount = getSetSpeedQuestions(set).length;
    const multipleChoiceCount = getSetSpeedQuestions(set).filter((q) => getQuestionType(q) === "multiple_choice").length;
    const trueFalseCount = getSetSpeedQuestions(set).filter((q) => getQuestionType(q) === "true_false").length;
    const shortAnswerCount = getSetSpeedQuestions(set).filter((q) => getQuestionType(q) === "short_answer").length;
    const pairCount = getSetPairs({ questions }).length;
    const createdBy = set.createdBy ? roleName(set.createdBy) : "Thành viên";
    return `
      <article class="glass-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between hover:shadow-lg transition">
        <div>
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="mb-2 flex flex-wrap items-center gap-1.5">
                <span class="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-extrabold text-indigo-700">${esc(set.subject || "Chưa phân môn")}</span>
                <span class="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">${speedCount} câu thi đấu</span>
              </div>
              <h3 class="break-words text-base sm:text-lg font-extrabold text-slate-900">${esc(set.title || "Bộ đề chưa có tên")}</h3>
              <p class="mt-1 line-clamp-2 text-xs text-slate-500">${esc(set.description || "Chưa có mô tả.")}</p>
            </div>
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-100 to-pink-100 grid place-items-center text-xl shrink-0">📚</div>
          </div>
          <div class="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-slate-600">
            <span class="rounded-xl bg-sky-50 text-sky-700 border border-sky-100 px-2.5 py-1">⚡ ${multipleChoiceCount} ABCD</span>
            <span class="rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 px-2.5 py-1">☑️ ${trueFalseCount} Đúng/Sai</span>
            <span class="rounded-xl bg-cyan-50 text-cyan-700 border border-cyan-100 px-2.5 py-1">✍️ ${shortAnswerCount} trả lời ngắn</span>
            <span class="rounded-xl bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-100 px-2.5 py-1">🧩 ${pairCount} cặp ghép</span>
          </div>
        </div>
        <div class="mt-4 pt-3 border-t border-indigo-100/70">
          <div class="flex flex-wrap gap-2">
            <button data-action="choose-mode" data-set-id="${esc(set.id)}" class="flex-1 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 px-3.5 py-2 text-xs sm:text-sm font-extrabold text-white shadow-xs hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40" ${role ? "" : "disabled"}>⚔️ Tạo phòng đấu</button>
            <button data-action="open-solo-mode" data-set-id="${esc(set.id)}" class="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40" ${role ? "" : "disabled"}>🎯 Chơi solo</button>
            <button data-action="preview" data-set-id="${esc(set.id)}" class="rounded-full border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50">Xem</button>
            <button data-action="delete-set" data-set-id="${esc(set.id)}" class="rounded-full border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100" aria-label="Xóa bộ đề">Xóa</button>
          </div>
          <p class="mt-2.5 text-[11px] text-slate-400">Người nhập: ${esc(createdBy)}</p>
        </div>
      </article>`;
  }).join("");

  const roomCards = waitingRooms.map((room) => {
    const host = room.hostRole;
    const canJoin = role && role !== host && room.status === "waiting";
    return `
      <article class="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50/90 to-orange-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800">● ĐANG CHỜ</span>
            <span class="text-xs font-semibold text-slate-500">Phòng ${esc(room.id.slice(0, 7).toUpperCase())}</span>
            <span class="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-100">${esc(room.subject || "")}</span>
          </div>
          <p class="mt-1 truncate font-extrabold text-slate-900">${esc(room.setTitle || "Phòng đấu học tập")}</p>
          <p class="text-xs text-slate-600">${esc(roleName(host))} đang chờ đối thủ · ${esc(modeLabel(room.gameMode))} · ${Number(room.questionCount || 0)} ${room.gameMode === "matching" ? "cặp" : "câu"}</p>
        </div>
        <button data-action="join-room" data-room-id="${esc(room.id)}" class="rounded-full px-5 py-2.5 text-xs sm:text-sm font-extrabold shadow-xs ${canJoin ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:opacity-95" : "bg-slate-200 text-slate-500"}" ${canJoin ? "" : "disabled"}>Vào thi đấu →</button>
      </article>`;
  }).join("");

  const historyCards = recentHistory.map((item) => {
    const winner = item.winnerRole;
    const result = winner ? `Thắng: ${roleNameFromHistory(item, winner)}` : "Kết quả: Hòa";
    const names = `${esc(roleNameFromHistory(item, "nam"))} vs ${esc(roleNameFromHistory(item, "ngoc"))}`;
    return `<div class="flex items-center justify-between gap-3 border-b border-indigo-100/70 py-2.5 last:border-0">
      <div class="min-w-0">
        <p class="truncate text-sm font-bold text-slate-800">${esc(item.setTitle || "Trận đấu")}</p>
        <p class="truncate text-xs text-slate-500">${names} · ${esc(modeLabel(item.gameMode))}</p>
      </div>
      <div class="shrink-0 text-right">
        <p class="text-xs font-extrabold ${winner ? "text-emerald-600" : "text-amber-600"}">${esc(result)}</p>
        <p class="text-xs font-bold tabular-nums text-indigo-600">${Number(item.scores?.nam || 0)} - ${Number(item.scores?.ngoc || 0)}</p>
      </div>
    </div>`;
  }).join("");

  const filterButtons = FILTERS.map((subject) => `
    <button data-action="filter" data-subject="${esc(subject)}" class="whitespace-nowrap rounded-full px-4 py-2 text-xs sm:text-sm font-bold transition ${filterSubject === subject ? "bg-indigo-600 text-white shadow-xs" : "bg-white/90 border border-indigo-100 text-slate-600 hover:bg-indigo-50"}">${esc(subject)}</button>
  `).join("");

  root.innerHTML = `
    <section id="arena-screen-root" class="space-y-6 mobile-arena-screen">
      <!-- Top Back Bar + Battle Header -->
      <div class="battle-banner sparkle-bg rounded-3xl p-5 sm:p-7 text-white relative overflow-hidden">
        <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between relative z-10">
          <div class="max-w-2xl">
            <div class="flex items-center gap-2 flex-wrap mb-2">
              <button type="button" onclick="if (window.matchMedia?.('(max-width: 639px)').matches && typeof window.setMobileHubView === 'function') setMobileHubView('home'); else setActiveSpace('chung')" class="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold">
                ← Quay lại
              </button>
              <span class="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-extrabold tracking-wide">🏆 ĐỐI ĐẦU REALTIME</span>
            </div>
            <h1 class="text-2xl sm:text-3xl font-black tracking-tight">Đấu trường học tập</h1>
            <p class="mt-1.5 text-xs sm:text-sm text-indigo-100 leading-relaxed">Hai người chơi cùng một bộ đề, cùng nhìn thấy diễn biến và cạnh tranh điểm số theo thời gian thực.</p>
            <p class="mt-2.5 text-xs text-indigo-100">Đang đăng nhập vai: <b class="text-amber-200">${role ? esc(roleName(role)) : "Chưa chọn vai"}</b></p>
          </div>
          <div class="grid grid-cols-2 gap-3 text-center shrink-0">
            <div class="rounded-2xl border border-white/20 bg-white/15 backdrop-blur-md p-3.5">
              <div class="text-2xl">⚡</div>
              <p class="mt-1 text-xs font-extrabold">Thi nhanh</p>
              <p class="text-[11px] text-indigo-100">15 giây / câu</p>
            </div>
            <div class="rounded-2xl border border-white/20 bg-white/15 backdrop-blur-md p-3.5">
              <div class="text-2xl">🧩</div>
              <p class="mt-1 text-xs font-extrabold">Ghép cặp</p>
              <p class="text-[11px] text-indigo-100">+50 điểm / cặp</p>
            </div>
          </div>
        </div>
      </div>

      ${noticeMarkup()}
      ${!role ? `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">Không xác định được <code>state.activeRole</code>. Hãy chọn <b>CaHeoo</b> hoặc <b>Tiểu•๑miêu❥</b> ở thanh trên cùng trước khi tạo/vào phòng.</div>` : ""}

      <!-- Open Waiting Rooms -->
      <section class="glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-lg font-extrabold text-slate-900">Phòng đang mở</h2>
            <p class="text-xs text-slate-500">Phòng chờ sẽ xuất hiện tức thì trên máy của người còn lại.</p>
          </div>
          <span class="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">${waitingRooms.length} phòng chờ</span>
        </div>
        <div class="space-y-2.5">${roomCards || `<div class="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/30 p-5 text-center text-xs sm:text-sm text-slate-500">Chưa có phòng nào đang chờ. Hãy bấm <b>Tạo phòng đấu</b> ở một bộ đề bên dưới.</div>`}</div>
      </section>

      <!-- Subject Library -->
      <section class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 class="text-lg sm:text-xl font-extrabold text-slate-900">Kho bộ đề theo môn học</h2>
            <p class="text-xs text-slate-500">Chọn môn học hoặc nhập bộ đề JSON mới từ file PDF/Word đã chuyển đổi.</p>
          </div>
          <a href="${sampleJsonDataUri()}" download="mau-bo-de-dau-truong.json" class="rounded-full border border-indigo-200 bg-white px-4 py-2 text-xs font-extrabold text-indigo-700 shadow-2xs hover:bg-indigo-50">↓ Tải file JSON mẫu</a>
        </div>
        <div class="flex gap-2 overflow-x-auto pb-1 custom-scroll">${filterButtons}</div>
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">${cards || `<div class="col-span-full glass-card rounded-3xl border border-dashed border-indigo-200 p-8 text-center"><div class="text-3xl">📂</div><p class="mt-2 font-bold text-slate-800">Chưa có bộ đề ở môn này</p><p class="mt-1 text-xs text-slate-500">Nhập file JSON ở khung bên dưới để tạo bộ đề đầu tiên.</p></div>`}</div>
      </section>

      <!-- Bottom Row: Import JSON + Match History -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section class="lg:col-span-7 glass-card rounded-3xl p-4 sm:p-5">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-base font-extrabold text-slate-900">Nhập bộ đề bằng FILE JSON</h2>
              <p class="text-xs text-slate-500">Hỗ trợ chọn file trên điện thoại và kéo-thả trên máy tính • tối đa 800 KB</p>
            </div>
            <span class="text-xl">📥</span>
          </div>
          <div data-drop-zone class="drop-zone p-6 text-center transition hover:border-indigo-400">
            <div class="text-3xl">📄</div>
            <p class="mt-2 font-bold text-sm text-slate-800">Kéo file .json vào đây</p>
            <p class="mt-1 text-xs text-slate-500">Hoặc chọn file JSON từ thiết bị của bạn.</p>
            <button data-action="choose-file" class="mt-4 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-sm hover:opacity-95">Chọn file JSON</button>
            <input id="arena-json-file" type="file" accept=".json,application/json" class="hidden">
          </div>
        </section>

        <section class="lg:col-span-5 glass-card rounded-3xl p-4 sm:p-5">
          <div class="mb-2 flex items-center justify-between">
            <h2 class="text-base font-extrabold text-slate-900">Lịch sử đấu gần đây</h2>
            <span class="text-xs font-semibold text-slate-400">6 trận gần nhất</span>
          </div>
          ${historyCards || `<p class="py-6 text-center text-xs text-slate-400">Chưa có trận đấu nào được lưu.</p>`}
        </section>
      </div>
      ${renderModal()}
    </section>`;
}

function roleNameFromHistory(item, role) {
  return item?.playerNames?.[role] || (role === "nam" ? "CaHeoo" : "Tiểu•๑miêu❥");
}

function sampleJsonDataUri() {
  const sample = {
    title: "Bộ đề mẫu - Tiếng Anh",
    subject: "Anh",
    mode: "both",
    description: "Ví dụ đủ 3 dạng câu: ABCD, một câu Đúng/Sai gồm các nhận định a–d và trả lời ngắn; kèm cặp ghép từ.",
    questions: [
      { id: 1, question: "Choose the correct meaning of 'abundant'.", options: ["Khan hiếm", "Dồi dào", "Nguy hiểm", "Chậm chạp"], answerIndex: 1, term: "abundant", meaning: "dồi dào", explanation: "Abundant có nghĩa là có số lượng lớn, phong phú." },
      { id: 2, question: "Choose the opposite of 'ancient'.", options: ["Modern", "Old", "Historic", "Traditional"], answerIndex: 0, term: "ancient", meaning: "cổ xưa", explanation: "Ancient là cổ xưa; modern là hiện đại." },
      { id: 3, type: "true_false", question: "Đánh giá các nhận định về HTML.", statements: [
        { label: "a", text: "HTML là ngôn ngữ đánh dấu siêu văn bản.", answer: true },
        { label: "b", text: "HTML dùng để định nghĩa cấu trúc nội dung trang web.", answer: true },
        { label: "c", text: "HTML là ngôn ngữ lập trình hướng đối tượng.", answer: false },
        { label: "d", text: "Tệp HTML thường có phần mở rộng .html.", answer: true }
      ], explanation: "HTML là ngôn ngữ đánh dấu, không phải ngôn ngữ lập trình." },
      { id: 4, type: "short_answer", question: "HTML là viết tắt của cụm từ tiếng Anh nào?", acceptedAnswers: ["Hyper Text Markup Language", "Hypertext Markup Language"], explanation: "HTML là Hyper Text Markup Language." },
      { id: 5, question: "Choose the correct meaning of 'accurate'.", options: ["Chính xác", "Ồn ào", "Rộng rãi", "Bất thường"], answerIndex: 0, term: "accurate", meaning: "chính xác", explanation: "Accurate mô tả điều gì đó đúng và chính xác." },
      { id: 6, question: "Choose the correct meaning of 'improve'.", options: ["Cải thiện", "Từ chối", "Biến mất", "So sánh"], answerIndex: 0, term: "improve", meaning: "cải thiện", explanation: "Improve có nghĩa là làm cho tốt hơn." },
      { id: 7, question: "Choose the correct meaning of 'benefit'.", options: ["Lợi ích", "Thách thức", "Thiệt hại", "Ký ức"], answerIndex: 0, term: "benefit", meaning: "lợi ích", explanation: "Benefit là lợi ích hoặc điều có ích." },
      { id: 8, question: "Choose the correct meaning of 'require'.", options: ["Yêu cầu", "Bảo vệ", "Đề xuất", "Phát triển"], answerIndex: 0, term: "require", meaning: "yêu cầu", explanation: "Require có nghĩa là cần hoặc yêu cầu điều gì đó." }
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
      <div class="rounded-2xl border border-indigo-100 bg-indigo-50/35 p-3.5">
        <p class="text-[11px] font-extrabold text-indigo-600">MỤC ${index + 1}</p>
        ${q.question ? `<p class="mt-1 whitespace-pre-wrap text-sm font-bold text-slate-900">${esc(q.question)}</p>` : ""}
        ${Array.isArray(q.options) && q.options.length ? `<ol class="mt-2 grid gap-1.5 text-xs text-slate-700 sm:grid-cols-2">${q.options.map((option, i) => `<li class="px-2.5 py-1.5 rounded-xl bg-white border ${i === q.answerIndex ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-bold' : 'border-slate-100'}">${String.fromCharCode(65 + i)}. ${esc(option)} ${i === q.answerIndex ? `✓` : ""}</li>`).join("")}</ol>` : ""}
        ${Array.isArray(q.statements) && q.statements.length ? `<div class="mt-2 space-y-1.5">${q.statements.map((statement) => `<p class="rounded-xl border border-indigo-100 bg-white px-3 py-2 text-xs text-slate-700"><b>${esc(statement.label || "")})</b> ${esc(statement.text)} <strong class="text-emerald-700">· ${statement.answer ? "Đúng" : "Sai"}</strong></p>`).join("")}</div>` : ""}
        ${Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length ? `<p class="mt-2 text-xs font-bold text-emerald-700">Đáp án: ${esc(q.acceptedAnswers.join(" / "))}</p>` : ""}
        ${q.term || q.meaning ? `<p class="mt-2 text-xs font-semibold text-slate-700"><span class="text-indigo-700">${esc(q.term || "")}</span> <span class="text-slate-400">↔</span> ${esc(q.meaning || "")}</p>` : ""}
        ${Array.isArray(q.pairs) && q.pairs.length ? `<div class="mt-2 space-y-1">${q.pairs.map((pair) => `<p class="text-[11px] text-slate-600"><span class="font-semibold text-indigo-700">${esc(pair.term)}</span> ↔ ${esc(pair.meaning)}</p>`).join("")}</div>` : ""}
        ${q.explanation ? `<p class="mt-1.5 text-xs text-slate-500">Giải thích: ${esc(q.explanation)}</p>` : ""}
      </div>`).join("");
    return `<div class="arena-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/50 backdrop-blur-xs p-3" style="margin-top:0" data-modal-backdrop>
      <div class="max-h-[88vh] w-full max-w-2xl overflow-hidden rounded-3xl border border-indigo-100 bg-white shadow-2xl">
        <div class="flex items-start justify-between border-b border-indigo-100 p-4 sm:p-5">
          <div>
            <h3 class="text-lg font-extrabold text-slate-900">${esc(set.title)}</h3>
            <p class="mt-0.5 text-xs text-slate-500">${esc(set.subject)} · ${(set.questions || []).length} mục</p>
          </div>
          <button data-action="close-modal" class="w-8 h-8 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 font-bold">✕</button>
        </div>
        <div class="max-h-[68vh] space-y-2.5 overflow-y-auto p-4 sm:p-5 custom-scroll">${questions}</div>
      </div>
    </div>`;
  }
  if (modal.type === "choose-mode" || modal.type === "choose-solo") {
    const isSoloPicker = modal.type === "choose-solo";
    const set = sets.find((item) => item.id === modal.setId);
    if (!set) return "";
    const speedCount = getSetSpeedQuestions(set).length;
    const pairCount = getSetPairs(set).length;
    const speedAllowed = modeSupports(set, "speed") && setAllowsGameMode(set, "speed");
    const streakAllowed = modeSupports(set, "streak") && setAllowsGameMode(set, "streak");
    const matchingAllowed = modeSupports(set, "matching") && setAllowsGameMode(set, "matching");
    const modeCard = (mode, allowed, title, icon, description, max, accent) => `
      <article class="rounded-2xl border ${accent.border} ${accent.bg} p-3.5 ${allowed ? "" : "opacity-40"}">
        <div class="flex items-start gap-3">
          <span class="text-2xl">${icon}</span>
          <div class="min-w-0 flex-1">
            <p class="font-extrabold text-slate-900">${title}</p>
            <p class="mt-0.5 text-xs text-slate-600">${description}</p>
            ${allowed ? renderQuestionCountPicker(mode, max) : `<p class="mt-2 text-xs text-rose-600">Bộ đề chưa có dữ liệu phù hợp.</p>`}
          </div>
        </div>
        <button data-action="${isSoloPicker ? "start-solo" : "create-room"}" data-mode="${mode}" data-set-id="${esc(set.id)}" class="mt-3 w-full rounded-full bg-gradient-to-r ${accent.button} px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95" ${allowed ? "" : "disabled"}>${isSoloPicker ? "Bắt đầu chơi solo" : `Tạo phòng ${title}`} →</button>
      </article>`;
    return `<div class="arena-modal-overlay fixed inset-0 z-50 grid place-items-center bg-slate-950/50 backdrop-blur-xs p-3" style="margin-top:0" data-modal-backdrop>
      <div class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-indigo-100 bg-white p-5 sm:p-6 shadow-2xl custom-scroll">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">${isSoloPicker ? "Chế độ chơi một mình" : "Thiết lập trận đấu"}</p>
            <h3 class="mt-1 text-lg font-black text-slate-900">${esc(set.title)}</h3>
            <p class="mt-1 text-xs text-slate-500">${isSoloPicker ? "Tự luyện tập, xem đáp án và ghi điểm cá nhân." : "Chọn chế độ và số lượng câu trước khi tạo phòng."}</p>
          </div>
          <button data-action="close-modal" class="w-8 h-8 shrink-0 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 font-bold">✕</button>
        </div>
        <div class="mt-4 grid gap-3">
          ${modeCard("speed", speedAllowed, "Thi trả lời nhanh", "⚡", isSoloPicker ? "15 giây mỗi câu · tự luyện phản xạ và xem đáp án sau mỗi lượt." : "15 giây mỗi câu · hai người cùng trả lời một câu theo nhịp chung.", speedCount, {border:"border-sky-200",bg:"bg-sky-50/70",button:"from-sky-500 to-blue-600"})}
          ${modeCard("streak", streakAllowed, "Đua streak", "🔥", isSoloPicker ? "Tự chọn đáp án, xem giải thích và xây chuỗi trả lời đúng." : "Mỗi người làm theo tốc độ riêng · thấy điểm, streak và tiến độ đối thủ realtime.", speedCount, {border:"border-amber-200",bg:"bg-amber-50/70",button:"from-amber-500 to-orange-600"})}
          ${modeCard("matching", matchingAllowed, "Ghép cặp từ / khái niệm", "🧩", isSoloPicker ? "Tự ghép từ / khái niệm · +50 điểm cho mỗi cặp đúng." : "Hai người ghép cặp trên bảng chung · +50 điểm mỗi cặp đúng.", pairCount, {border:"border-fuchsia-200",bg:"bg-fuchsia-50/70",button:"from-fuchsia-500 to-purple-600"})}
        </div>
        <p class="mt-4 text-[11px] text-slate-400">Số câu được chốt khi tạo phòng. Nếu nhập nhiều hơn số câu có sẵn, hệ thống tự lấy tối đa số câu hiện có.</p>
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
  } else if (action === "choose-mode" || action === "open-solo-mode") {
    const selectedSet = sets.find((item) => item.id === target.dataset.setId);
    const speedMax = getSetSpeedQuestions(selectedSet).length;
    const pairMax = getSetPairs(selectedSet).length;
    modal = {
      type: action === "open-solo-mode" ? "choose-solo" : "choose-mode",
      setId: target.dataset.setId,
      counts: { speed: Math.min(10, speedMax), streak: Math.min(10, speedMax), matching: Math.min(10, pairMax) }
    };
    renderLibrary();
  } else if (action === "set-question-count") {
    if (modal?.type === "choose-mode" || modal?.type === "choose-solo") {
      const mode = target.dataset.mode;
      const set = sets.find((item) => item.id === modal.setId);
      const max = mode === "matching" ? getSetPairs(set).length : getSetSpeedQuestions(set).length;
      modal.counts = { ...(modal.counts || {}), [mode]: Math.max(1, Math.min(max, Number(target.dataset.count) || 1)) };
      renderLibrary();
    }
  } else if (action === "create-room" || action === "start-solo") {
    const count = modal?.counts?.[target.dataset.mode];
    if (action === "start-solo") startSoloGame(target.dataset.setId, target.dataset.mode, count).catch(showAsyncError);
    else createRoom(target.dataset.setId, target.dataset.mode, count).catch(showAsyncError);
  } else if (action === "join-room") {
    joinWaitingRoom(target.dataset.roomId).catch(showAsyncError);
  } else if (action === "delete-set") {
    deleteQuestionSet(target.dataset.setId).catch(showAsyncError);
  } else if (action === "answer") {
    submitSpeedAnswer(Number(target.dataset.index), Number(target.dataset.questionIndex)).catch(showAsyncError);
  } else if (action === "streak-answer") {
    submitStreakAnswer(Number(target.dataset.index), Number(target.dataset.questionIndex)).catch(showAsyncError);
  } else if (action === "select-truefalse") {
    const questionIndex = Number(target.dataset.questionIndex);
    const statementIndex = Number(target.dataset.statementIndex);
    const value = target.dataset.value === "true";
    const draft = readAnswerDraft(questionIndex);
    const choices = Array.isArray(draft.choices) ? [...draft.choices] : [];
    choices[statementIndex] = value;
    writeAnswerDraft(questionIndex, { ...draft, choices });
    renderRoom();
  } else if (action === "submit-structured-answer") {
    const questionIndex = Number(target.dataset.questionIndex);
    const question = speedQuestions()[questionIndex];
    if (!question) return;
    try {
      const response = collectStructuredResponse(question, questionIndex);
      const submit = roomData?.gameMode === "streak" ? submitStreakResponse : submitSpeedResponse;
      submit(response, questionIndex).catch(showAsyncError);
    } catch (error) { showAsyncError(error); }
  } else if (action === "arena-fullscreen") {
    enterArenaFullscreen().catch(showAsyncError);
  } else if (action === "arena-minimize") {
    exitArenaFullscreen();
  } else if (action === "arena-exit") {
    exitArenaFullscreen();
    leaveRoom().catch(showAsyncError);
  } else if (action === "streak-next") {
    advanceStreakQuestion(Number(target.dataset.questionIndex)).catch(showAsyncError);
  } else if (action === "pick-term") {
    selectMatchItem("term", Number(target.dataset.pairIndex));
  } else if (action === "pick-meaning") {
    selectMatchItem("meaning", Number(target.dataset.pairIndex));
  } else if (action === "leave-room") {
    leaveRoom().catch(showAsyncError);
  } else if (action === "replay") {
    if (roomSet && roomData) {
      if (soloMode) startSoloGame(roomSet.id, roomData.gameMode, roomData.questionCount).catch(showAsyncError);
      else createRoom(roomSet.id, roomData.gameMode, roomData.questionCount).catch(showAsyncError);
    }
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
    return;
  }
  if (target instanceof HTMLInputElement && target.dataset.countMode && (modal?.type === "choose-mode" || modal?.type === "choose-solo")) {
    const mode = target.dataset.countMode;
    const set = sets.find((item) => item.id === modal.setId);
    const max = mode === "matching" ? getSetPairs(set).length : getSetSpeedQuestions(set).length;
    const selected = Math.max(1, Math.min(max, Number.parseInt(target.value, 10) || 1));
    modal.counts = { ...(modal.counts || {}), [mode]: selected };
    target.value = String(selected);
  }
}

function handleInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || !target.matches("[data-arena-short-answer]")) return;
  const questionIndex = Number(target.dataset.questionIndex);
  const draft = readAnswerDraft(questionIndex);
  writeAnswerDraft(questionIndex, { ...draft, responseText: target.value });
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
      renderArenaScreen(`<div class="glass-card mx-auto max-w-xl rounded-3xl px-4 py-12 text-center"><div class="text-4xl">⚠️</div><h2 class="mt-3 text-xl font-black text-slate-900">Không thể mở phòng đấu</h2><p class="mt-2 text-sm text-rose-600">${esc(message)}</p><button data-action="back-library" class="mt-6 rounded-full bg-indigo-600 px-5 py-3 font-bold text-white">Về kho bộ đề</button></div>`);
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

function normalizeQuestionTypeToken(value) {
  return String(value || "").toLocaleLowerCase("vi")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[\s-]+/g, "_").trim();
}

function normalizeQuestionItem(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const question = String(item.question ?? item.prompt ?? item.text ?? "").trim();
  const options = Array.isArray(item.options)
    ? item.options.filter((option) => typeof option === "string").map((option) => option.trim()).filter(Boolean).slice(0, 8)
    : [];
  const rawType = normalizeQuestionTypeToken(item.type || item.questionType || item.kind || "");
  const rawStatements = item.statements ?? item.assertions ?? item.claims ?? item.subQuestions ?? item.subquestions ?? item.trueFalseItems ?? item.true_false_items;
  const statementEntries = Array.isArray(rawStatements)
    ? rawStatements
    : (rawStatements && typeof rawStatements === "object" ? Object.entries(rawStatements).map(([label, value]) => ({ label, ...(typeof value === "string" ? { text: value } : value) })) : []);

  const booleanOptionPair = options.length === 2
    && options.some((value) => parseTruthValue(value) === true)
    && options.some((value) => parseTruthValue(value) === false);
  const explicitTrueFalse = ["true_false", "truefalse", "tf", "true/false", "dung_sai", "dung/sai", "boolean_group", "true_false_group"].includes(rawType);
  if (statementEntries.length || explicitTrueFalse || booleanOptionPair) {
    const answerPool = item.answers ?? item.correctAnswers ?? item.correct_answers ?? item.expectedAnswers ?? item.expected_answers
      ?? item.answerKey ?? item.answer_key
      ?? (Array.isArray(item.answer) || (item.answer && typeof item.answer === "object") ? item.answer : undefined)
      ?? (Array.isArray(item.correct) || (item.correct && typeof item.correct === "object") ? item.correct : undefined);
    let statements = statementEntries.map((entry, statementIndex) => {
      const obj = typeof entry === "string" ? { text: entry } : (entry && typeof entry === "object" ? entry : {});
      const label = String(obj.label || obj.letter || String.fromCharCode(97 + statementIndex)).trim().replace(/[.)]$/g, "").toLowerCase();
      const text = String(obj.text ?? obj.statement ?? obj.question ?? obj.content ?? obj.prompt ?? "").trim();
      let answerValue = obj.answer ?? obj.correctAnswer ?? obj.correct_answer ?? obj.expected ?? obj.value ?? obj.isTrue ?? obj.is_true ?? obj.isCorrect ?? obj.is_correct ?? obj.correctValue ?? obj.correct_value ?? obj.correct;
      if (answerValue === undefined && answerPool != null) {
        if (Array.isArray(answerPool)) answerValue = answerPool[statementIndex];
        else if (typeof answerPool === "object") answerValue = answerPool[label] ?? answerPool[label.toUpperCase()] ?? answerPool[statementIndex];
      }
      return { label: /^[a-d]$/.test(label) ? label : String.fromCharCode(97 + statementIndex), text, answer: parseTruthValue(answerValue) };
    }).filter((entry) => entry.text);
    if (!statements.length && booleanOptionPair) {
      const answerIndex = Number.parseInt(item.answerIndex, 10);
      const statementText = String(item.statement ?? item.claim ?? item.assertion ?? question).trim();
      if (statementText && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < 2) {
        statements = [{ label: "a", text: statementText, answer: parseTruthValue(options[answerIndex]) }];
      }
    }
    const displayQuestion = statementEntries.length ? question : (String(item.context ?? item.title ?? "Nhận định sau đây:").trim() || "Nhận định sau đây:");
    if (!displayQuestion || !statements.length || statements.some((entry) => typeof entry.answer !== "boolean")) return null;
    const pairs = [
      ...(Array.isArray(item.pairs) ? item.pairs : []),
      ...(item.term && item.meaning ? [{ term: item.term, meaning: item.meaning }] : [])
    ].map((pair) => ({
      term: String(pair?.term ?? "").trim(),
      meaning: String(pair?.meaning ?? "").trim()
    })).filter((pair) => pair.term && pair.meaning).slice(0, 200);
    return {
      id: typeof item.id === "string" || typeof item.id === "number" ? item.id : index + 1,
      type: "true_false", question: displayQuestion, statements, options: [], answerIndex: -1,
      term: "", meaning: "", pairs,
      explanation: String(item.explanation || item.explain || "").trim()
    };
  }

  const shortSource = item.acceptedAnswers ?? item.acceptableAnswers ?? item.answerVariants ?? item.answer_variants ?? item.correctAnswers ?? item.expectedAnswers ?? item.answer ?? item.correctAnswer ?? item.correct_answer ?? item.expectedAnswer ?? item.expected_answer ?? item.answerText ?? item.answer_text ?? item.shortAnswer ?? item.short_answer ?? item.answers ?? item.correct;
  const explicitShort = ["short_answer", "shortanswer", "short", "short_text", "fill_blank", "text_answer", "numeric", "tra_loi_ngan", "short_response", "free_response", "constructed_response", "free_text", "fill_in", "tu_luan"].includes(rawType);
  const acceptedAnswers = (Array.isArray(shortSource) ? shortSource : shortSource == null ? [] : [shortSource])
    .flatMap((value) => value && typeof value === "object" ? [value.text ?? value.value ?? value.answer ?? ""] : [value])
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .slice(0, 20);
  const answerIndex = Number.isInteger(item.answerIndex) ? item.answerIndex : Number.parseInt(item.answerIndex, 10);
  const speedValid = question.length > 0 && options.length >= 2 && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < options.length;
  if (explicitShort || (!options.length && question && acceptedAnswers.length)) {
    if (!question || !acceptedAnswers.length) return null;
    return {
      id: typeof item.id === "string" || typeof item.id === "number" ? item.id : index + 1,
      type: "short_answer", question, options: [], answerIndex: -1,
      acceptedAnswers, term: "", meaning: "",
      explanation: String(item.explanation || item.explain || "").trim()
    };
  }
  const term = typeof item.term === "string" ? item.term.trim() : "";
  const meaning = typeof item.meaning === "string" ? item.meaning.trim() : "";
  const pairValid = term.length > 0 && meaning.length > 0;
  if (!speedValid && !pairValid) return null;
  return {
    id: typeof item.id === "string" || typeof item.id === "number" ? item.id : index + 1,
    type: speedValid ? "multiple_choice" : "matching",
    question: speedValid ? question : "",
    options: speedValid ? options : [],
    answerIndex: speedValid ? answerIndex : -1,
    acceptedAnswers: [],
    statements: [],
    term: pairValid ? term : "",
    meaning: pairValid ? meaning : "",
    explanation: String(item.explanation || item.explain || "").trim()
  };
}

function normalizeQuestionSet(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("JSON phải là một đối tượng bộ đề.");
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const subject = typeof raw.subject === "string" ? raw.subject.trim() : "";
  const mode = ["both", "speed", "matching"].includes(raw.mode) ? raw.mode : "both";
  if (!title) throw new Error('Thiếu trường "title".');
  if (!SUBJECTS.includes(subject)) throw new Error(`Trường "subject" phải là một trong: ${SUBJECTS.join(", ")}.`);
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) throw new Error('Trường "questions" phải là mảng có ít nhất một phần tử.');

  // Old files often store statements a/b/c/d as four separate Đúng/Sai rows.
  // Merge them into one question before enforcing the 200-question limit.
  const groupedSource = groupLegacyTrueFalseQuestions(raw.questions);
  const incompleteLegacyGroups = groupedSource.filter((item) => item?._legacyGrouped && item.statements?.length !== 4);
  if (incompleteLegacyGroups.length) {
    throw new Error(`Có ${incompleteLegacyGroups.length} nhóm Đúng/Sai bị thiếu ý a, b, c hoặc d. Có thể bạn đã bốc ngẫu nhiên từng dòng trước khi gom nhóm. Hãy dùng file đề đã gom đủ 4 ý trước khi chọn ngẫu nhiên.`);
  }
  const questions = groupedSource.map((item, index) => normalizeQuestionItem(item, index)).filter(Boolean);
  if (questions.length > 200) throw new Error("Mỗi bộ đề tối đa 200 mục/câu hỏi sau khi nhóm các nhận định Đúng/Sai.");
  const speedCount = questions.filter(isPlayableArenaQuestion).length;
  const pairCount = questions.filter((q) => q.term && q.meaning).length;
  if (!questions.length) throw new Error("Không tìm thấy câu hỏi hợp lệ, câu trả lời ngắn, nhóm Đúng/Sai hoặc cặp term/meaning hợp lệ.");
  if ((mode === "speed" || mode === "both") && speedCount < 1) throw new Error('Chế độ thi nhanh cần ít nhất một câu trắc nghiệm, nhóm Đúng/Sai hoặc câu trả lời ngắn hợp lệ.');
  if ((mode === "matching" || mode === "both") && pairCount < 2 && mode === "matching") throw new Error('Chế độ ghép cặp cần ít nhất hai mục có đủ "term" và "meaning".');
  if (mode === "both" && speedCount < 1 && pairCount < 2) throw new Error("Bộ đề cần câu hỏi thi nhanh hoặc ít nhất hai cặp ghép.");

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
  const cleanedText = text.replace(/^\uFEFF/, "").trim();
  let parsed;
  try { parsed = JSON.parse(cleanedText); }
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
  setNotice(`Đã nhập thành công bộ đề “${data.title}” vào môn ${data.subject}.`, "success");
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

function getQuestionType(question) {
  const explicit = normalizeQuestionTypeToken(question?.type || question?.questionType || question?.kind || "");
  if (["true_false", "truefalse", "tf", "true/false", "dung_sai", "dung/sai", "boolean_group", "true_false_group"].includes(explicit) || (Array.isArray(question?.statements) && question.statements.length > 0)) return "true_false";
  if (["short_answer", "shortanswer", "short", "short_text", "fill_blank", "text_answer", "numeric", "tra_loi_ngan", "short_response", "free_response", "constructed_response", "free_text", "fill_in", "tu_luan"].includes(explicit) || (Array.isArray(question?.acceptedAnswers) && question.acceptedAnswers.length > 0)) return "short_answer";
  return "multiple_choice";
}

function parseTruthValue(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : null;
  const normalized = String(value ?? "").trim().toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  if (["dung", "d", "true", "1", "yes", "y", "t", "correct"].includes(normalized)) return true;
  if (["sai", "s", "false", "0", "no", "n", "f", "incorrect"].includes(normalized)) return false;
  return null;
}

function extractFlatTrueFalse(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const options = Array.isArray(item.options) ? item.options.map((value) => String(value).trim()) : [];
  const answerIndex = Number(item.answerIndex);
  const binaryOptions = options.length === 2
    && options.some((value) => parseTruthValue(value) === true)
    && options.some((value) => parseTruthValue(value) === false)
    && Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < 2;

  // Older imports may already have normalized each legacy row into a
  // one-statement true_false record. Its statement text still contains the
  // original stem + (a)/(b)/(c)/(d), so recover it before displaying it alone.
  const nestedStatement = Array.isArray(item.statements) && item.statements.length === 1
    ? item.statements[0]
    : null;
  const explicitType = normalizeQuestionTypeToken(item.type || item.questionType || item.kind || "");
  const normalizedSingle = !!nestedStatement
    && ["true_false", "truefalse", "tf", "true/false", "dung_sai", "boolean_group", "true_false_group"].includes(explicitType);
  if (!binaryOptions && !normalizedSingle) return null;

  const questionText = String(binaryOptions
    ? (item.question || item.prompt || "")
    : (nestedStatement.text || nestedStatement.statement || nestedStatement.question || "")).trim();
  const answer = binaryOptions
    ? parseTruthValue(options[answerIndex])
    : parseTruthValue(nestedStatement.answer ?? nestedStatement.correct ?? nestedStatement.expected);
  if (typeof answer !== "boolean") return null;

  const patterns = [
    /(?:[—–-]\s*)?(?:Nhận định|Mệnh đề|Phát biểu|Ý)\s*\(?([a-d])\)?\s*[:：]\s*(.+)$/i,
    /\(?([a-d])\)\s*[:：]\s*(.+)$/i,
    /(?:^|\s)([a-d])\s*[).:：-]\s*(.+)$/i
  ];
  for (const pattern of patterns) {
    const match = questionText.match(pattern);
    if (!match) continue;
    const suffix = match[0];
    const base = questionText.slice(0, questionText.length - suffix.length).replace(/[\s—–:;,-]+$/g, "").trim();
    const statementText = String(match[2] || item.term || "").trim();
    if (!base || !statementText) continue;
    const pairs = [
      ...(Array.isArray(item.pairs) ? item.pairs : []),
      ...(item.term && item.meaning ? [{ term: item.term, meaning: item.meaning }] : [])
    ].map((pair) => ({ term: String(pair?.term || "").trim(), meaning: String(pair?.meaning || "").trim() }))
      .filter((pair) => pair.term && pair.meaning);
    return {
      base,
      key: base.toLocaleLowerCase("vi").replace(/\s+/g, " "),
      label: String(match[1]).toLowerCase(),
      text: statementText,
      answer,
      id: item.id,
      pairs,
      term: typeof item.term === "string" ? item.term.trim() : "",
      meaning: typeof item.meaning === "string" ? item.meaning.trim() : "",
      explanation: item.explanation || ""
    };
  }
  return null;
}

function groupLegacyTrueFalseQuestions(rawQuestions) {
  const source = Array.isArray(rawQuestions) ? rawQuestions : [];
  const output = new Array(source.length);
  const buckets = new Map();

  // Do not require a/b/c/d rows to be adjacent. Randomized/filtered imports
  // can scatter statements throughout the file; collect them by shared stem.
  source.forEach((item, index) => {
    const flat = extractFlatTrueFalse(item);
    if (!flat) {
      output[index] = item;
      return;
    }

    let group = buckets.get(flat.key);
    if (!group) {
      group = {
        id: flat.id,
        type: "true_false",
        question: flat.base,
        statements: [],
        pairs: [],
        _explanations: [],
        _firstIndex: index,
        _legacyGrouped: true
      };
      buckets.set(flat.key, group);
      output[index] = group;
    } else {
      // The group is emitted at its first occurrence only.
      output[index] = null;
    }

    if (!group.statements.some((statement) => statement.label === flat.label)) {
      group.statements.push({ label: flat.label, text: flat.text, answer: flat.answer });
    }
    for (const pair of flat.pairs || []) {
      if (!group.pairs.some((existing) => existing.term === pair.term && existing.meaning === pair.meaning)) group.pairs.push(pair);
    }
    if (flat.term && flat.meaning && !group.pairs.some((pair) => pair.term === flat.term && pair.meaning === flat.meaning)) {
      group.pairs.push({ term: flat.term, meaning: flat.meaning });
    }
    if (String(flat.explanation || "").trim()) group._explanations.push(String(flat.explanation).trim());
  });

  return output.filter((item) => item !== null && item !== undefined).map((item) => {
    if (!item || !item._legacyGrouped || !Array.isArray(item.statements)) return item;
    const statements = [...item.statements].sort((a, b) => String(a.label).localeCompare(String(b.label)));
    const explanations = [...new Set(item._explanations || [])];
    return {
      id: item.id,
      type: "true_false",
      question: item.question,
      statements,
      pairs: item.pairs || [],
      explanation: item.explanation || explanations.join(" "),
      _legacyGrouped: true
    };
  });
}

function isPlayableArenaQuestion(question) {
  const type = getQuestionType(question);
  if (type === "true_false") return Array.isArray(question.statements) && question.statements.length > 0 && (!(question._legacyGrouped) || question.statements.length === 4) && question.statements.every((item) => item?.text && typeof item.answer === "boolean");
  if (type === "short_answer") return !!String(question.question || "").trim() && Array.isArray(question.acceptedAnswers) && question.acceptedAnswers.length > 0;
  return !!question.question && Array.isArray(question.options) && question.options.length >= 2 && Number.isInteger(question.answerIndex) && question.answerIndex >= 0 && question.answerIndex < question.options.length;
}

function getSetSpeedQuestions(set) {
  return groupLegacyTrueFalseQuestions(set?.questions || []).filter(isPlayableArenaQuestion);
}

function getSetPairs(set) {
  // Keep the original top-level pair order for version-1 rooms that already
  // saved pairIndices. New grouped True/False records add their nested pairs
  // after the direct pair at that question's original position.
  return (set?.questions || []).flatMap((question) => {
    const direct = question?.term && question?.meaning
      ? [{ term: question.term, meaning: question.meaning }]
      : [];
    const nested = Array.isArray(question?.pairs)
      ? question.pairs.filter((pair) => pair?.term && pair?.meaning).map((pair) => ({ term: pair.term, meaning: pair.meaning }))
      : [];
    return [...direct, ...nested];
  });
}

function getRoomPairs() {
  const available = getSetPairs(roomSet);
  const indices = roomData?.pairIndices;
  return Array.isArray(indices) ? indices.map((index) => available[index]).filter(Boolean) : available;
}

function matchingRound(roundIndex) {
  const pairs = getRoomPairs();
  const start = roundIndex * PAIRS_PER_ROUND;
  return pairs.slice(start, start + PAIRS_PER_ROUND).map((question, index) => ({
    pairIndex: start + index,
    term: question.term,
    meaning: question.meaning
  }));
}

async function createRoom(setId, gameMode, requestedCount = 10) {
  const role = currentRole();
  if (!role) throw new Error('Không xác định được vai người chơi. Hãy chọn CaHeoo hoặc Tiểu•๑miêu❥ ở góc trên.');
  const set = sets.find((item) => item.id === setId);
  if (!set) throw new Error("Không tìm thấy bộ đề. Hãy tải lại trang rồi thử lại.");
  if (!modeSupports(set, gameMode)) throw new Error("Bộ đề không có đủ dữ liệu cho chế độ chơi này.");
  if (!setAllowsGameMode(set, gameMode)) throw new Error("Bộ đề không hỗ trợ chế độ đã chọn.");

  const isMatching = gameMode === "matching";
  const availableCount = isMatching ? getSetPairs(set).length : getSetSpeedQuestions(set).length;
  if (availableCount < 1) throw new Error("Bộ đề hiện không có câu hỏi hợp lệ cho chế độ này.");
  const questionCount = Math.max(1, Math.min(availableCount, Number.parseInt(requestedCount, 10) || Math.min(10, availableCount)));
  const selectedIndices = shuffledIndices(availableCount, questionCount);

  modal = null;
  notice = "";
  const newRoomRef = doc(collection(db, "arena_rooms"));
  const now = Date.now();
  await setDoc(newRoomRef, {
    status: "waiting",
    questionFormatVersion: 2,
    hostRole: role,
    guestRole: null,
    setId: set.id,
    setTitle: set.title,
    subject: set.subject,
    gameMode,
    questionCount,
    ...(isMatching ? { pairIndices: selectedIndices } : { questionIndices: selectedIndices }),
    currentIndex: 0,
    scores: { nam: 0, ngoc: 0 },
    correctCounts: { nam: 0, ngoc: 0 },
    streaks: { nam: 0, ngoc: 0 },
    bestStreaks: { nam: 0, ngoc: 0 },
    playerProgress: gameMode === "streak" ? {
      nam: { currentIndex: 0, score: 0, correctCount: 0, streak: 0, bestStreak: 0, completed: false, answers: {} },
      ngoc: { currentIndex: 0, score: 0, correctCount: 0, streak: 0, bestStreak: 0, completed: false, answers: {} }
    } : {},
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

async function startSoloGame(setId, gameMode, requestedCount = 10) {
  const role = currentRole();
  const set = sets.find((item) => item.id === setId);
  if (!role) throw new Error("Hãy chọn hồ sơ người chơi trước khi bắt đầu.");
  if (!set) throw new Error("Không tìm thấy bộ đề. Hãy tải lại trang.");
  if (!modeSupports(set, gameMode) || !setAllowsGameMode(set, gameMode)) throw new Error("Bộ đề không có dữ liệu phù hợp với chế độ này.");
  const isMatching = gameMode === "matching";
  const availableCount = isMatching ? getSetPairs(set).length : getSetSpeedQuestions(set).length;
  const questionCount = Math.max(1, Math.min(availableCount, Number.parseInt(requestedCount, 10) || Math.min(10, availableCount)));
  const indices = shuffledIndices(availableCount, questionCount);
  stopSubscriptions();
  stopTimer();
  soloMode = true;
  view = "room";
  roomId = `solo-${Date.now().toString(36)}`;
  roomSet = set;
  const now = Date.now();
  roomData = {
    id: roomId, isSolo: true, questionFormatVersion: 2, status: "playing", hostRole: role, guestRole: null,
    setId: set.id, setTitle: set.title, subject: set.subject, gameMode, questionCount,
    ...(isMatching ? { pairIndices: indices } : { questionIndices: indices }),
    currentIndex: 0, scores: { nam: 0, ngoc: 0 }, correctCounts: { nam: 0, ngoc: 0 },
    streaks: { nam: 0, ngoc: 0 }, bestStreaks: { nam: 0, ngoc: 0 },
    playerProgress: {
      nam: { currentIndex: 0, score: 0, correctCount: 0, streak: 0, bestStreak: 0, completed: false, answers: {} },
      ngoc: { currentIndex: 0, score: 0, correctCount: 0, streak: 0, bestStreak: 0, completed: false, answers: {} }
    },
    answers: {}, matchedPairs: [], firstCorrectRole: null, phase: gameMode === "speed" ? "question" : gameMode,
    playerNames: { [role]: roleName(role) }, playerAvatars: { [role]: roleAvatar(role) },
    createdAtMs: now, startedAtMs: now,
    questionDeadlineAt: gameMode === "speed" ? now + SPEED_SECONDS * 1000 : null
  };
  modal = null;
  notice = "";
  selectedTerm = null;
  selectedMeaning = null;
  matchOrderKey = "";
  matchMeaningOrder = [];
  progressBusy = false;
  renderRoom();
  tickHandle = setInterval(roomTick, 1000);
}

async function joinWaitingRoom(id) {
  const role = currentRole();
  if (!role) throw new Error('Không xác định được vai người chơi.');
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
    const phase = data.gameMode === "speed" ? "question" : data.gameMode === "streak" ? "streak" : "matching";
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
  renderArenaScreen(`<div class="glass-card mx-auto max-w-4xl rounded-3xl px-4 py-12 text-center text-slate-600"><div class="text-3xl">⏳</div><p class="mt-3 font-semibold">Đang kết nối phòng đấu...</p></div>`);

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
  // Existing rooms keep their original indices; newly created rooms use grouped
  // True/False questions and the expanded short-answer capable question list.
  const available = Number(roomData?.questionFormatVersion || 1) >= 2
    ? getSetSpeedQuestions(roomSet)
    : (roomSet?.questions || []).filter((q) => q.question && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < q.options.length);
  const indices = roomData?.questionIndices;
  return Array.isArray(indices) ? indices.map((index) => available[index]).filter(Boolean) : available;
}

function roleStatus(role, answers) {
  const answer = answers?.[role];
  if (!answer) return "Đang suy nghĩ...";
  return answer.correct ? "Đã trả lời đúng ✓" : "Đã trả lời";
}

function playerSummaryCard(role, data) {
  const score = Number(data?.scores?.[role] || 0);
  const correct = Number(data?.correctCounts?.[role] || 0);
  const name = data?.playerNames?.[role] || roleName(role);
  const avatar = data?.playerAvatars?.[role] || roleAvatar(role);
  const avatarHtml = avatar && /^(https?:\/\/|data:image\/)/i.test(avatar)
    ? `<img src="${esc(avatar)}" alt="" class="h-14 w-14 rounded-full border-2 border-indigo-200 object-cover shadow-xs">`
    : `<div class="grid h-14 w-14 place-items-center rounded-full bg-indigo-100 text-xl font-black text-indigo-700">${esc(name.slice(0, 1))}</div>`;
  const isWinner = data?.winnerRole === role;
  return `<div class="rounded-3xl border ${isWinner ? "border-emerald-300 bg-emerald-50/80" : "border-indigo-100 bg-white"} p-5 text-center shadow-sm">
    <div class="mx-auto w-fit">${avatarHtml}</div>
    <p class="mt-2 truncate font-extrabold text-slate-900">${esc(name)}</p>
    <p class="mt-3 text-3xl font-black tabular-nums text-indigo-600">${score}</p>
    <p class="text-xs font-semibold text-slate-400">điểm</p>
    <p class="mt-2 text-xs font-semibold text-slate-600">${correct} câu / cặp đúng</p>
    ${data.gameMode === "streak" ? `<p class="mt-1 text-[11px] font-bold text-amber-600">🔥 Streak tốt nhất: ${Number(data.bestStreaks?.[role] || data.playerProgress?.[role]?.bestStreak || 0)}</p>` : ""}
    ${isWinner ? `<span class="mt-3 inline-block rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-extrabold text-white">🏆 CHIẾN THẮNG</span>` : ""}
  </div>`;
}

function renderRoom() {
  if (!root || view !== "room") return;
  if (!roomData) {
    renderArenaScreen(`<div class="glass-card mx-auto max-w-4xl rounded-3xl px-4 py-10 text-center text-slate-600">Đang tải dữ liệu phòng...</div>`);
    return;
  }
  const role = currentRole();
  const participant = role && (role === roomData.hostRole || role === roomData.guestRole);
  const status = roomData.status;
  if (status === "finished") {
    stopTimer();
    renderFinishedRoom();
    return;
  }
  if (status === "cancelled" || status === "closed") {
    stopTimer();
    renderArenaScreen(`<div class="glass-card mx-auto max-w-xl rounded-3xl px-4 py-12 text-center"><div class="text-4xl">🚪</div><h2 class="mt-3 text-2xl font-black text-slate-900">Phòng đấu đã đóng</h2><p class="mt-2 text-sm text-slate-500">${roomData.finishReason === "missing" ? "Phòng không còn tồn tại." : "Chủ phòng đã hủy phòng chờ hoặc trận đấu đã kết thúc."}</p><button data-action="back-library" class="mt-6 rounded-full bg-indigo-600 px-6 py-3 font-extrabold text-white">Về kho bộ đề</button></div>`);
    return;
  }
  if (!participant) {
    renderArenaScreen(`<div class="glass-card mx-auto max-w-xl rounded-3xl px-4 py-12 text-center"><div class="text-4xl">🔒</div><h2 class="mt-3 text-2xl font-black text-slate-900">Bạn không thuộc phòng này</h2><p class="mt-2 text-sm text-slate-500">Phòng chỉ dành cho hai vai nam và ngoc đã tham gia.</p><button data-action="back-library" class="mt-6 rounded-full bg-indigo-600 px-6 py-3 font-extrabold text-white">Về kho bộ đề</button></div>`);
    return;
  }

  const players = soloMode
    ? `<div class="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">${avatarMarkup(role, "h-10 w-10")}<div class="min-w-0"><p class="truncate text-sm font-extrabold text-slate-900">${esc(roleName(role))}</p><p class="text-[11px] font-semibold text-emerald-700">Chế độ tự luyện tập · Không cần đối thủ</p></div></div>`
    : `<div class="grid grid-cols-2 gap-3">
      <div class="flex items-center gap-2.5 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3">${avatarMarkup(roomData.hostRole, "h-10 w-10")}<div class="min-w-0"><p class="truncate text-xs sm:text-sm font-extrabold text-slate-900">${esc(roomData.playerNames?.[roomData.hostRole] || roleName(roomData.hostRole))}</p><p class="text-[11px] font-semibold text-indigo-600">Chủ phòng</p></div></div>
      <div class="flex items-center gap-2.5 rounded-2xl border border-pink-100 bg-pink-50/50 p-3">${roomData.guestRole ? avatarMarkup(roomData.guestRole, "h-10 w-10") : `<div class="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-400 border border-pink-200 font-bold">?</div>`}<div class="min-w-0"><p class="truncate text-xs sm:text-sm font-extrabold text-slate-900">${roomData.guestRole ? esc(roomData.playerNames?.[roomData.guestRole] || roleName(roomData.guestRole)) : "Đang chờ..."}</p><p class="text-[11px] font-semibold text-pink-600">Đối thủ</p></div></div>
    </div>`;

  const content = status === "waiting"
    ? renderWaitingContent()
    : roomData.gameMode === "speed" ? renderSpeedGame()
      : roomData.gameMode === "streak" ? renderStreakGame()
        : renderMatchingGame();

  renderArenaScreen(`<div class="mx-auto w-full max-w-4xl space-y-4">
    <header class="glass-card rounded-3xl p-4 sm:p-5">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-[11px] font-extrabold tracking-widest text-indigo-600">${soloMode ? "🎯 CHẾ ĐỘ LUYỆN TẬP CÁ NHÂN" : "⚔️ ĐẤU TRƯỜNG REALTIME"}</p>
          <h1 class="mt-1 text-lg sm:text-xl font-black text-slate-900">${esc(roomData.setTitle || roomSet?.title || "Trận đấu học tập")}</h1>
          <p class="mt-0.5 text-xs text-slate-500">${esc(roomData.subject || roomSet?.subject || "")} · ${esc(modeLabel(roomData.gameMode))} · ${Number(roomData.questionCount || 0)} ${roomData.gameMode === "matching" ? "cặp" : "câu"}${soloMode ? " · Chơi một mình" : ` · Phòng ${esc(roomId.slice(0, 7).toUpperCase())}`}</p>
        </div>

      </div>
      <div class="mt-4">${players}</div>
    </header>
    ${matchNotice && Date.now() < matchNoticeUntil ? `<div class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">${esc(matchNotice)}</div>` : ""}
    ${content}
  </div>`);
}

function renderWaitingContent() {
  const role = currentRole();
  const isHost = role === roomData.hostRole;
  return `<section class="glass-card rounded-3xl border border-amber-200 bg-gradient-to-b from-amber-50/70 to-white p-6 sm:p-8 text-center">
    <div class="text-4xl">${isHost ? "🕰️" : "⌛"}</div>
    <h2 class="mt-3 text-xl font-black text-slate-900">${isHost ? "Đang chờ đối thủ vào phòng" : "Phòng đang chờ người chơi"}</h2>
    <p class="mt-2 text-xs sm:text-sm text-slate-600 max-w-md mx-auto">${isHost ? "Mở tài khoản/vai người chơi còn lại trên thiết bị kia. Phòng sẽ tự xuất hiện ngay trong mục Phòng đang mở." : "Hãy quay về danh sách phòng và tham gia bằng vai người chơi còn lại."}</p>
    <div class="mx-auto mt-5 max-w-xs rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3.5">
      <p class="text-[10px] font-bold uppercase tracking-wider text-indigo-500">Mã phòng đấu</p>
      <p class="mt-1 select-all font-mono text-2xl font-black tracking-[0.2em] text-indigo-700">${esc(roomId.slice(0, 8).toUpperCase())}</p>
    </div>
    <div class="mt-4 inline-flex items-center gap-2 text-xs font-bold text-amber-700"><span class="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500"></span>Đang đồng bộ danh sách người chơi...</div>
  </section>`;
}

function answerDraftKey(questionIndex) {
  return `${roomId || ""}:${currentRole() || ""}:${roomData?.gameMode || ""}:${questionIndex}`;
}

function readAnswerDraft(questionIndex) {
  return answerDrafts[answerDraftKey(questionIndex)] || {};
}

function writeAnswerDraft(questionIndex, value) {
  answerDrafts[answerDraftKey(questionIndex)] = value;
}

function normalizeShortAnswer(value) {
  return String(value ?? "").trim().toLocaleLowerCase("vi")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[“”‘’]/g, "'").replace(/[.,;:!?()[\]{}]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

function evaluateArenaResponse(question, response) {
  const type = getQuestionType(question);
  if (type === "true_false") {
    const expected = question.statements || [];
    const choices = Array.isArray(response?.choices) ? response.choices : [];
    const results = expected.map((statement, index) => ({
      label: statement.label || String.fromCharCode(97 + index),
      text: statement.text,
      expected: statement.answer,
      chosen: typeof choices[index] === "boolean" ? choices[index] : null,
      correct: typeof choices[index] === "boolean" && choices[index] === statement.answer
    }));
    const correctCount = results.filter((item) => item.correct).length;
    const answeredCount = results.filter((item) => item.chosen !== null).length;
    return {
      type, choices: results.map((item) => item.chosen), results,
      correct: results.length > 0 && correctCount === results.length,
      correctCount, totalStatements: results.length,
      answeredCount, points: results.length ? Math.round(correctCount / results.length * 100) : 0
    };
  }
  if (type === "short_answer") {
    const responseText = String(response?.responseText ?? "").trim();
    const accepted = Array.isArray(question.acceptedAnswers) ? question.acceptedAnswers : [];
    const correct = !!responseText && accepted.some((answer) => normalizeShortAnswer(answer) === normalizeShortAnswer(responseText));
    return { type, responseText, correct, points: correct ? 100 : 0, acceptedAnswers: accepted };
  }
  const choice = Number(response?.choice);
  const correct = Number.isInteger(choice) && choice === question.answerIndex;
  return { type: "multiple_choice", choice: Number.isInteger(choice) ? choice : -1, correct, points: correct ? 100 : 0 };
}

function renderArenaQuestionInput(question, questionIndex, actionName, savedAnswer = null, reveal = false) {
  const type = getQuestionType(question);
  const locked = !!savedAnswer || reveal || (roomData?.gameMode === "speed" && roomData?.phase !== "question");
  if (type === "true_false") {
    const draft = readAnswerDraft(questionIndex);
    const chosen = savedAnswer?.choices || [];
    const rows = question.statements.map((statement, index) => {
      const value = typeof chosen[index] === "boolean" ? chosen[index] : draft.choices?.[index];
      const correctValue = statement.answer;
      const stateClass = reveal && savedAnswer
        ? (value === correctValue ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800")
        : "border-slate-200 bg-white text-slate-800";
      return `<div class="arena-tf-row rounded-2xl border border-indigo-100 bg-white/80 p-3">
        <div class="flex items-start gap-2"><span class="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-100 text-xs font-black uppercase text-indigo-700">${esc(statement.label || String.fromCharCode(97 + index))}</span><p class="min-w-0 flex-1 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-800">${esc(statement.text)}</p></div>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <button type="button" data-action="select-truefalse" data-question-index="${questionIndex}" data-statement-index="${index}" data-value="true" class="min-h-11 rounded-xl border-2 px-3 py-2 text-sm font-extrabold transition ${value === true ? (reveal && savedAnswer ? stateClass : "border-emerald-400 bg-emerald-50 text-emerald-800") : "border-slate-200 bg-slate-50 text-slate-600"}" ${locked ? "disabled" : ""}>✓ Đúng</button>
          <button type="button" data-action="select-truefalse" data-question-index="${questionIndex}" data-statement-index="${index}" data-value="false" class="min-h-11 rounded-xl border-2 px-3 py-2 text-sm font-extrabold transition ${value === false ? (reveal && savedAnswer ? stateClass : "border-rose-400 bg-rose-50 text-rose-800") : "border-slate-200 bg-slate-50 text-slate-600"}" ${locked ? "disabled" : ""}>✕ Sai</button>
        </div>
        ${reveal && savedAnswer ? `<p class="mt-2 text-xs font-bold ${value === correctValue ? "text-emerald-700" : "text-rose-700"}">Đáp án: ${correctValue ? "Đúng" : "Sai"}${value === null || value === undefined ? " · Bạn chưa chọn" : ` · Bạn chọn ${value ? "Đúng" : "Sai"}`}</p>` : ""}
      </div>`;
    }).join("");
    const selectedCount = question.statements.filter((_, index) => typeof (chosen[index] ?? draft.choices?.[index]) === "boolean").length;
    return `<div class="mt-4 space-y-2.5"><div class="flex flex-wrap items-center justify-between gap-2"><b class="text-sm text-indigo-800">Câu gồm đủ 4 ý a–d · chọn Đúng/Sai cho từng ý</b><span class="text-xs font-bold text-slate-500">${selectedCount}/${question.statements.length} đã chọn</span></div>${rows}${!savedAnswer ? `<button data-action="submit-structured-answer" data-question-index="${questionIndex}" class="mt-1 min-h-12 w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm disabled:opacity-40" ${selectedCount !== question.statements.length || locked ? "disabled" : ""}>Nộp cả câu Đúng / Sai →</button>` : ""}</div>`;
  }
  if (type === "short_answer") {
    const draft = readAnswerDraft(questionIndex);
    const value = savedAnswer?.responseText ?? draft.responseText ?? "";
    return `<div class="mt-4 rounded-2xl border border-sky-100 bg-sky-50/50 p-4">
      <label class="block text-sm font-extrabold text-slate-800" for="arena-short-answer-${questionIndex}">✍️ Nhập câu trả lời ngắn</label>
      <input id="arena-short-answer-${questionIndex}" data-arena-short-answer data-question-index="${questionIndex}" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(value)}" placeholder="Nhập đáp án của bạn..." class="mt-2 min-h-12 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-semibold text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" ${locked ? "disabled" : ""}>
      ${!savedAnswer ? `<button data-action="submit-structured-answer" data-question-index="${questionIndex}" class="mt-3 min-h-12 w-full rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-600 px-4 py-3 text-sm font-extrabold text-white shadow-sm" ${locked ? "disabled" : ""}>Nộp câu trả lời →</button>` : ""}
      <p class="mt-2 text-[11px] text-slate-500">Hệ thống không phân biệt chữ hoa/chữ thường, dấu tiếng Việt và khoảng trắng thừa.</p>
    </div>`;
  }
  const chosen = savedAnswer ? Number(savedAnswer.choice) : -1;
  return `<div class="mt-4 grid gap-2.5 sm:grid-cols-2">${question.options.map((option, optionIndex) => {
    const isSelected = chosen === optionIndex;
    const isCorrect = optionIndex === question.answerIndex;
    let style = "border-indigo-100 bg-white text-slate-800 hover:bg-indigo-50/80 hover:border-indigo-300";
    if (savedAnswer && reveal && isCorrect) style = "border-emerald-400 bg-emerald-50 text-emerald-950 font-bold";
    else if (savedAnswer && isSelected && !savedAnswer.correct) style = "border-rose-300 bg-rose-50 text-rose-900";
    else if (savedAnswer) style = "border-slate-100 bg-slate-50 text-slate-400";
    return `<button data-action="${actionName}" data-index="${optionIndex}" data-question-index="${questionIndex}" class="flex min-h-14 items-center gap-3 rounded-2xl border-2 p-3.5 text-left text-sm transition ${style}" ${locked ? "disabled" : ""}><span class="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700 text-xs font-black">${String.fromCharCode(65 + optionIndex)}</span><span class="flex-1">${esc(option)}</span>${savedAnswer && reveal && isCorrect ? `<span class="ml-auto text-emerald-600 font-black">✓</span>` : ""}</button>`;
  }).join("")}</div>`;
}

function renderArenaAnswerFeedback(question, answer) {
  if (!answer) return "";
  const type = getQuestionType(question);
  const correct = !!answer.correct;
  const shell = correct ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50";
  let details = "";
  if (type === "true_false") {
    details = `<div class="mt-2 space-y-1.5">${(question.statements || []).map((statement, index) => {
      const expected = statement.answer;
      const selected = answer.choices?.[index];
      return `<p class="text-sm ${selected === expected ? "text-emerald-800" : "text-rose-800"}"><b>${esc(statement.label || String.fromCharCode(97 + index))}.</b> ${expected ? "Đúng" : "Sai"} ${selected === expected ? "✓" : `· Bạn chọn ${selected === true ? "Đúng" : selected === false ? "Sai" : "Chưa chọn"}`}</p>`;
    }).join("")}</div>${Number.isFinite(Number(answer.correctCount)) ? `<p class="mt-2 text-xs font-bold text-indigo-700">Đúng ${Number(answer.correctCount)}/${Number(answer.totalStatements || question.statements.length)} nhận định · ${Number(answer.points || 0)} điểm</p>` : ""}`;
  } else if (type === "short_answer") {
    details = `<p class="mt-2 text-sm text-slate-700">Bạn trả lời: <b>${esc(answer.responseText || "Chưa trả lời")}</b></p><p class="mt-1 text-sm text-emerald-800">Đáp án được chấp nhận: <b>${esc((question.acceptedAnswers || []).join(" / "))}</b></p>`;
  } else {
    details = `<p class="mt-2 text-sm text-slate-800">Đáp án đúng: <b>${String.fromCharCode(65 + question.answerIndex)}. ${esc(question.options[question.answerIndex])}</b></p>`;
  }
  return `<div class="mt-4 rounded-2xl border ${shell} p-4" role="status" aria-live="polite"><div class="text-base font-black ${correct ? "text-emerald-800" : "text-rose-800"}">${correct ? "✓ Chính xác!" : "✕ Chưa chính xác!"}</div>${details}${question.explanation ? `<p class="mt-2 text-sm leading-6 text-slate-700"><b>Giải thích:</b> ${esc(question.explanation)}</p>` : ""}</div>`;
}

function collectStructuredResponse(question, questionIndex) {
  const type = getQuestionType(question);
  const draft = readAnswerDraft(questionIndex);
  if (type === "true_false") {
    const choices = question.statements.map((_, index) => draft.choices?.[index]);
    if (choices.some((value) => typeof value !== "boolean")) throw new Error("Hãy chọn Đúng hoặc Sai cho tất cả nhận định a, b, c, d trước khi nộp.");
    return { choices };
  }
  if (type === "short_answer") {
    const input = root?.querySelector(`[data-arena-short-answer][data-question-index="${questionIndex}"]`);
    const responseText = String(input?.value ?? draft.responseText ?? "").trim();
    if (!responseText) throw new Error("Bạn chưa nhập câu trả lời ngắn.");
    return { responseText };
  }
  return null;
}

function handleArenaKeydown(event) {
  if (event.key === "Escape" && fullscreenFallback) exitArenaFullscreen();
}

function updateArenaFullscreenButtons() {
  if (!root) return;
  const screen = arenaScreenElement || root.querySelector("#arena-screen-root");
  const active = !!screen && (document.fullscreenElement === screen || screen.classList.contains("arena-fullscreen-fallback"));
  root.querySelectorAll('[data-action="arena-fullscreen"]').forEach((button) => button.classList.toggle("hidden", active));
  root.querySelectorAll('[data-action="arena-minimize"]').forEach((button) => button.classList.toggle("hidden", !active));
}

async function enterArenaFullscreen() {
  const screen = arenaScreenElement || root?.querySelector("#arena-screen-root");
  if (!screen) return;
  try {
    if (screen.requestFullscreen) {
      await screen.requestFullscreen({ navigationUI: "hide" });
    } else {
      throw new Error("Fullscreen API không hỗ trợ trên trình duyệt này.");
    }
  } catch (error) {
    // iOS/Safari and some embedded browsers do not expose Fullscreen API for HTML.
    fullscreenFallback = true;
    screen.classList.add("arena-fullscreen-fallback");
    document.body.classList.add("arena-fullscreen-active");
    console.info("Arena dùng chế độ toàn màn hình tương thích:", error?.message || error);
  }
  updateArenaFullscreenButtons();
}

function exitArenaFullscreen(update = true) {
  const screen = arenaScreenElement || root?.querySelector("#arena-screen-root");
  if (screen?.classList) screen.classList.remove("arena-fullscreen-fallback");
  document.body.classList.remove("arena-fullscreen-active");
  fullscreenFallback = false;
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch((error) => console.warn("Không thể thu nhỏ Arena:", error));
  }
  if (update) updateArenaFullscreenButtons();
}

function renderSpeedGame() {
  const questions = speedQuestions();
  const index = Number(roomData.currentIndex || 0);
  const q = questions[index];
  if (!q) return `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">Bộ đề không còn câu hỏi thi đấu hợp lệ. Hãy rời phòng và chọn bộ đề khác.</div>`;
  const role = currentRole();
  const answers = roomData.answers || {};
  const myAnswer = answers[role];
  const isReveal = roomData.phase === "reveal";
  const deadline = Number(roomData.questionDeadlineAt || 0);
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const type = getQuestionType(q);
  const instruction = type === "true_false"
    ? "Chọn Đúng hoặc Sai cho từng nhận định a–d, sau đó nộp cả câu một lần."
    : type === "short_answer" ? "Nhập câu trả lời ngắn rồi bấm Nộp câu trả lời." : "Chọn một đáp án A, B, C hoặc D.";
  const responseInput = renderArenaQuestionInput(q, index, "answer", myAnswer, isReveal);
  const statusText = isReveal
    ? (soloMode ? "Đã mở đáp án · chuẩn bị sang câu tiếp theo." : "Đáp án đã được mở.")
    : myAnswer ? (soloMode ? "Bạn đã trả lời. Đang hiển thị kết quả..." : (myAnswer.correct ? "Bạn đã trả lời đúng! Đang chờ đối thủ..." : "Đã nhận câu trả lời của bạn. Đang chờ đối thủ..."))
      : instruction;
  const scoreCards = (soloMode ? [role] : ["nam", "ngoc"]).map((r) => `<div class="rounded-2xl border border-indigo-100 bg-white/80 p-3 text-center"><p class="truncate text-xs font-extrabold text-slate-800">${esc(roomData.playerNames?.[r] || roleName(r))}</p><p class="mt-1 text-xs font-semibold ${answers[r] ? (answers[r].correct ? "text-emerald-600" : "text-amber-600") : "text-slate-400"}">${esc(roleStatus(r, answers))}</p><p class="mt-1 text-base font-black tabular-nums text-indigo-600">${Number(roomData.scores?.[r] || 0)} điểm</p></div>`).join("");
  return `<section class="glass-card rounded-3xl p-4 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3"><div><span class="rounded-full bg-sky-100 px-3 py-1 text-xs font-extrabold text-sky-700">⚡ THI TRẢ LỜI NHANH</span><p class="mt-2 text-xs font-bold text-slate-500">Câu ${index + 1} / ${questions.length}</p></div>
      <div class="min-w-24 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-center"><p class="text-[10px] font-bold uppercase text-indigo-500">${isReveal ? "Chuyển câu" : "Thời gian"}</p><p data-arena-timer class="text-2xl font-black tabular-nums text-indigo-700">${isReveal ? Math.max(0, Math.ceil((Number(roomData.revealUntil || 0) - Date.now()) / 1000)) : `00:${String(seconds).padStart(2, "0")}`}</p></div>
    </div>
    <div class="mt-5 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-purple-50/70 to-pink-50/70 p-4 sm:p-5"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-[10px] font-extrabold tracking-widest text-indigo-600">CÂU HỎI</p><span class="rounded-full bg-white/80 px-2.5 py-1 text-[10px] font-extrabold text-indigo-700">${type === "true_false" ? "ĐÚNG / SAI · NHÓM A–D" : type === "short_answer" ? "TRẢ LỜI NGẮN" : "TRẮC NGHIỆM"}</span></div><h2 class="mt-1.5 whitespace-pre-wrap text-base font-extrabold leading-relaxed text-slate-900 sm:text-lg">${esc(q.question)}</h2></div>
    ${responseInput}
    <p class="mt-4 text-center text-xs font-semibold text-slate-500">${esc(statusText)}</p>
    ${isReveal ? renderArenaAnswerFeedback(q, myAnswer || {}) : ""}
    <div class="mt-4 grid ${soloMode ? "grid-cols-1" : "grid-cols-2"} gap-3">${scoreCards}</div>
  </section>`;
}


function streakMilestoneMarkup(progress, total) {
  const done = Math.max(0, Math.min(total, Number(progress?.currentIndex || 0)));
  const percent = total ? Math.round(done / total * 100) : 0;
  const milestones = [25, 50, 75, 100];
  return `<div class="mt-3">
    <div class="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500"><span>Tiến độ ${done}/${total}</span><span class="tabular-nums text-indigo-600">${percent}%</span></div>
    <div class="h-2.5 overflow-hidden rounded-full bg-indigo-100"><div class="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-pink-500 transition-all" style="width:${percent}%"></div></div>
    <div class="mt-1.5 flex justify-between">${milestones.map((mark) => `<span class="text-[9px] font-bold ${percent >= mark ? "text-emerald-600" : "text-slate-300"}">${mark}%${percent >= mark ? " ✓" : ""}</span>`).join("")}</div>
  </div>`;
}

function renderStreakGame() {
  const questions = speedQuestions();
  const total = Math.min(Number(roomData.questionCount || questions.length), questions.length);
  const role = currentRole();
  const otherRole = role === "nam" ? "ngoc" : "nam";
  const progress = roomData.playerProgress || {};
  const defaults = { currentIndex: 0, score: 0, correctCount: 0, streak: 0, bestStreak: 0, completed: false, answers: {} };
  const mine = { ...defaults, ...(progress[role] || {}) };
  const theirs = { ...defaults, ...(progress[otherRole] || {}) };
  const myIndex = Math.max(0, Math.min(total, Number(mine.currentIndex || 0)));
  const otherIndex = Math.max(0, Math.min(total, Number(theirs.currentIndex || 0)));
  const q = questions[myIndex];
  const otherName = roomData.playerNames?.[otherRole] || roleName(otherRole);
  const otherPercent = total ? Math.round(otherIndex / total * 100) : 0;
  const answer = mine.answers?.[myIndex] || null;
  if (mine.completed || !q) {
    const waitingOpponent = soloMode ? "Bạn đã hoàn thành phần luyện tập cá nhân." : (theirs.completed ? "Cả hai đã hoàn thành. Kết quả trận đấu đã được chốt." : "Bạn có thể ở lại màn hình này để theo dõi tiến độ realtime.");
    const opponentPanel = soloMode ? "" : `<div class="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4"><div class="flex items-center justify-between gap-3"><b class="text-sm text-slate-800">${theirs.completed ? "Đối thủ đã hoàn thành" : `Đang chờ ${esc(otherName)}`}</b><span class="text-xs font-bold text-indigo-600">${otherPercent}%</span></div>${streakMilestoneMarkup(theirs,total)}<p class="mt-2 text-xs text-slate-500">${waitingOpponent}</p></div>`;
    return `<section class="glass-card rounded-3xl p-4 sm:p-6"><div class="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 text-center"><div class="text-4xl">🏁</div><h2 class="mt-2 text-xl font-black text-emerald-800">Bạn đã hoàn thành ${total} câu!</h2><p class="mt-1 text-sm text-slate-600">Điểm của bạn: <b class="text-indigo-700">${Number(mine.score || 0)}</b> · Đúng ${Number(mine.correctCount || 0)}/${total} · Chuỗi tốt nhất: <b>${Number(mine.bestStreak || 0)}</b></p>${streakMilestoneMarkup(mine,total)}<p class="mt-2 text-xs text-slate-500">${waitingOpponent}</p></div>${opponentPanel}</section>`;
  }
  const type = getQuestionType(q);
  const responseInput = renderArenaQuestionInput(q, myIndex, "streak-answer", answer, !!answer);
  const helper = type === "true_false" ? "Chọn Đúng/Sai cho cả nhóm nhận định rồi nộp một lần." : type === "short_answer" ? "Nhập câu trả lời ngắn, hệ thống sẽ tự đối chiếu đáp án." : "Chọn một đáp án để xem kết quả và lời giải ngay.";
  return `<section class="glass-card rounded-3xl p-4 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3"><div><span class="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">🔥 ĐƯỜNG ĐUA STREAK</span><p class="mt-2 text-xs font-bold text-slate-500">Câu ${myIndex+1} / ${total} · Làm theo tốc độ riêng</p></div><div class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-center"><p class="text-[10px] font-bold uppercase text-amber-600">Chuỗi hiện tại</p><p class="text-2xl font-black tabular-nums text-orange-600">🔥 ${Number(mine.streak||0)}</p></div></div>
    <div class="mt-4 grid ${soloMode ? "grid-cols-1" : "grid-cols-2"} gap-3"><div class="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3"><p class="text-[10px] font-bold uppercase text-indigo-500">Điểm của bạn</p><p class="mt-1 text-2xl font-black tabular-nums text-indigo-700">${Number(mine.score||0)}</p><p class="text-[11px] text-slate-500">Đúng ${Number(mine.correctCount||0)} · Kỷ lục streak ${Number(mine.bestStreak||0)}</p></div>${soloMode ? "" : `<div class="rounded-2xl border border-pink-100 bg-pink-50/70 p-3"><p class="text-[10px] font-bold uppercase text-pink-500">Đối thủ · ${esc(otherName)}</p><p class="mt-1 text-2xl font-black tabular-nums text-pink-700">${Number(theirs.score||0)}</p><p class="text-[11px] text-slate-500">${otherIndex}/${total} câu · ${otherPercent}% · 🔥 ${Number(theirs.streak||0)}</p></div>`}</div>
    ${streakMilestoneMarkup(mine,total)}
    <div class="mt-4 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-purple-50/70 to-pink-50/70 p-4 sm:p-5"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-[10px] font-extrabold tracking-widest text-indigo-600">CÂU HỎI ${myIndex+1}</p><span class="rounded-full bg-white/80 px-2.5 py-1 text-[10px] font-extrabold text-indigo-700">${type === "true_false" ? "ĐÚNG / SAI · A–D" : type === "short_answer" ? "TRẢ LỜI NGẮN" : "TRẮC NGHIỆM"}</span></div><h2 class="mt-1.5 whitespace-pre-wrap text-base font-extrabold leading-relaxed text-slate-900 sm:text-lg">${esc(q.question)}</h2></div>
    ${responseInput}
    ${answer ? `${renderArenaAnswerFeedback(q,answer)}<p class="mt-2 text-xs font-bold ${answer.correct ? "text-emerald-700" : "text-rose-700"}">${answer.correct ? `+${Number(answer.points||0)} điểm${Number(answer.bonus||0) ? ` (thưởng streak +${Number(answer.bonus)})` : ""}` : "Không bị trừ điểm · Chuỗi streak đã trở về 0"}</p><button data-action="streak-next" data-question-index="${myIndex}" class="mt-3 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 text-sm font-extrabold text-white shadow-md hover:brightness-105">${myIndex+1>=total ? "Hoàn thành lượt chơi" : "Đã hiểu – Câu tiếp theo →"}</button>` : `<p class="mt-3 text-center text-xs font-semibold text-slate-500">${esc(helper)}</p>`}
    ${soloMode ? "" : `<div class="mt-4 rounded-2xl border border-slate-100 bg-white/80 p-3"><div class="flex items-center justify-between gap-2 text-xs"><b class="text-slate-700">Tiến độ của ${esc(otherName)}</b><b class="text-pink-600">${otherIndex}/${total}</b></div>${streakMilestoneMarkup(theirs,total)}</div>`}
    <div class="mt-3 rounded-2xl border border-amber-100 bg-amber-50/60 p-3 text-xs leading-relaxed text-amber-900"><b>Cách tính điểm:</b> Câu đúng +100 điểm. Từ streak thứ 3 được thưởng thêm +2, +4, +6... Câu sai không trừ điểm, chỉ đặt lại streak về 0. Nhóm Đúng/Sai được chấm theo cả nhóm nhận định.</div>
  </section>`;
}

function renderMatchingGame() {
  const roundIndex = Number(roomData.currentIndex || 0);
  const round = matchingRound(roundIndex);
  if (!round.length) return `<div class="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">Bộ đề không còn cặp ghép hợp lệ. Hãy rời phòng và chọn bộ đề khác.</div>`;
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
    return `<button data-action="pick-term" data-pair-index="${pair.pairIndex}" class="min-h-14 rounded-2xl border-2 px-3.5 py-3 text-left text-xs sm:text-sm font-bold transition ${done ? "border-emerald-200 bg-emerald-50 text-emerald-700 opacity-70" : selected ? "border-indigo-500 bg-indigo-100 text-indigo-950 shadow-xs" : "border-indigo-100 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50"}" ${done ? "disabled" : ""}>${done ? "✓ " : ""}${esc(pair.term)}</button>`;
  }).join("");
  const meaningButtons = matchMeaningOrder.map((pairIndex) => {
    const pair = round.find((item) => item.pairIndex === pairIndex);
    if (!pair) return "";
    const done = matched.has(pairIndex);
    const selected = selectedMeaning === pairIndex;
    return `<button data-action="pick-meaning" data-pair-index="${pairIndex}" class="min-h-14 rounded-2xl border-2 px-3.5 py-3 text-left text-xs sm:text-sm font-medium transition ${done ? "border-emerald-200 bg-emerald-50 text-emerald-700 opacity-70" : selected ? "border-pink-500 bg-pink-100 text-pink-950 shadow-xs" : "border-pink-100 bg-white text-slate-800 hover:border-pink-300 hover:bg-pink-50/50"}" ${done ? "disabled" : ""}>${done ? "✓ " : ""}${esc(pair.meaning)}</button>`;
  }).join("");
  const totalPairs = getRoomPairs().length;
  const completedPairs = matched.size;
  const elapsed = Math.max(0, Math.floor((Date.now() - Number(roomData.startedAtMs || Date.now())) / 1000));
  return `<section class="glass-card rounded-3xl p-4 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <span class="rounded-full bg-fuchsia-100 px-3 py-1 text-xs font-extrabold text-fuchsia-700">🧩 GHÉP CẶP TỪ / KHÁI NIỆM</span>
        <p class="mt-2 text-xs font-bold text-slate-500">Lượt ${roundIndex + 1} / ${Math.ceil(totalPairs / PAIRS_PER_ROUND)}</p>
      </div>
      <div class="rounded-2xl border border-pink-200 bg-pink-50 px-4 py-2 text-center">
        <p class="text-[10px] font-bold uppercase text-pink-500">Thời gian</p>
        <p data-arena-timer class="text-2xl font-black tabular-nums text-pink-700">${formatClock(elapsed)}</p>
      </div>
    </div>
    <div class="mt-4 flex items-center justify-between gap-3 text-xs text-slate-500">
      <span>Chọn một mục bên trái rồi ghép với nghĩa bên phải.</span>
      <b class="shrink-0 text-emerald-600">${completedPairs} / ${totalPairs} cặp</b>
    </div>
    <div class="mt-2 h-2.5 overflow-hidden rounded-full bg-indigo-100"><div class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-pink-500 transition-all" style="width:${Math.min(100, totalPairs ? completedPairs / totalPairs * 100 : 0)}%"></div></div>
    <div class="mt-5 grid grid-cols-2 gap-3">
      <div><p class="mb-2 text-center text-xs font-extrabold uppercase tracking-wider text-indigo-600">Từ / Công thức</p><div class="grid gap-2">${termButtons}</div></div>
      <div><p class="mb-2 text-center text-xs font-extrabold uppercase tracking-wider text-pink-600">Nghĩa / Tên gọi</p><div class="grid gap-2">${meaningButtons}</div></div>
    </div>
    <div class="mt-5 grid ${soloMode ? "grid-cols-1" : "grid-cols-2"} gap-3">${(soloMode ? [currentRole()] : ["nam", "ngoc"]).map((r) => `<div class="rounded-2xl border border-indigo-100 bg-white/80 p-3 text-center"><p class="truncate text-xs font-extrabold text-slate-800">${esc(roomData.playerNames?.[r] || roleName(r))}</p><p class="mt-1 text-lg font-black tabular-nums text-indigo-600">${Number(roomData.scores?.[r] || 0)} điểm</p><p class="text-[11px] font-semibold text-slate-500">${Number(roomData.correctCounts?.[r] || 0)} cặp đúng</p></div>`).join("")}</div>
    ${matchNotice && Date.now() < matchNoticeUntil ? `<p class="mt-3 text-center text-xs font-bold text-amber-700">${esc(matchNotice)}</p>` : ""}
    ${roundComplete ? `<p class="mt-4 text-center text-sm font-extrabold text-emerald-600">Hoàn thành lượt! Đang chuyển lượt tiếp theo...</p>` : ""}
  </section>`;
}

function formatClock(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderFinishedRoom() {
  if (soloMode) {
    const role = currentRole();
    const progress = roomData.playerProgress?.[role] || {};
    const duration = formatClock(Math.max(0, Math.floor((Number(roomData.finishedAtMs || Date.now()) - Number(roomData.startedAtMs || Date.now())) / 1000)));
    renderArenaScreen(`<div class="mx-auto w-full max-w-2xl space-y-5"><div class="battle-banner sparkle-bg rounded-3xl p-6 sm:p-8 text-center text-white"><div class="text-5xl">🏁</div><p class="mt-3 text-xs font-extrabold tracking-[0.25em] text-amber-200">HOÀN THÀNH LUYỆN TẬP</p><h1 class="mt-2 text-2xl sm:text-3xl font-black">Bạn đã hoàn thành!</h1><p class="mt-2 text-xs sm:text-sm text-indigo-100">${esc(roomData.setTitle || "Bộ đề")} · ${esc(modeLabel(roomData.gameMode))} · ${duration}</p></div><div class="glass-card rounded-3xl p-5 text-center"><div class="mx-auto w-fit">${avatarMarkup(role, "h-16 w-16")}</div><h2 class="mt-3 text-lg font-extrabold text-slate-900">${esc(roleName(role))}</h2><p class="mt-2 text-4xl font-black text-indigo-700 tabular-nums">${Number(roomData.scores?.[role] || progress.score || 0)} điểm</p><p class="mt-1 text-sm text-slate-500">Đúng ${Number(roomData.correctCounts?.[role] || progress.correctCount || 0)} / ${Number(roomData.questionCount || 0)} ${roomData.gameMode === "matching" ? "cặp" : "câu"}</p>${roomData.gameMode === "streak" ? `<p class="mt-1 text-xs font-bold text-amber-600">🔥 Streak tốt nhất: ${Number(progress.bestStreak || 0)}</p>` : ""}</div><div class="flex flex-col gap-2 sm:flex-row"><button data-action="replay" class="flex-1 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-extrabold text-white">↻ Chơi lại</button><button data-action="leave-room" class="rounded-full border border-indigo-200 bg-white px-6 py-3 text-sm font-bold text-slate-700">Về kho bộ đề</button></div></div>`);
    return;
  }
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
  renderArenaScreen(`<div class="mx-auto w-full max-w-3xl space-y-5">
    <div class="battle-banner sparkle-bg rounded-3xl p-6 sm:p-8 text-center text-white">
      <div class="text-5xl">${draw ? "🤝" : "🏆"}</div>
      <p class="mt-3 text-xs font-extrabold tracking-[0.25em] text-amber-200">TRẬN ĐẤU KẾT THÚC</p>
      <h1 class="mt-2 text-2xl sm:text-3xl font-black">${draw ? "Kết quả hòa!" : `Chiến thắng thuộc về ${esc(roleNameFromHistory(roomData, winner))}!`}</h1>
      <p class="mt-2 text-xs sm:text-sm text-indigo-100">${esc(finishReason)}</p>
      <p class="mt-1.5 text-xs text-indigo-200">${esc(roomData.setTitle || "Bộ đề")} · ${esc(modeLabel(roomData.gameMode))} · ${Number(roomData.questionCount || 0)} ${roomData.gameMode === "matching" ? "cặp" : "câu"} · ${duration}</p>
    </div>
    <div class="grid grid-cols-2 gap-4">${playerSummaryCard("nam", roomData)}${playerSummaryCard("ngoc", roomData)}</div>
    <div class="glass-card rounded-3xl p-4 sm:p-5">
      <h2 class="font-extrabold text-slate-900">Bảng xếp hạng</h2>
      <div class="mt-3 space-y-2">
        <div class="flex items-center justify-between rounded-2xl bg-sky-50/80 border border-sky-100 p-3"><span class="text-sm font-bold text-slate-800">1. ${esc(left)}</span><b class="tabular-nums text-indigo-600">${Number(roomData.scores?.nam || 0)} điểm</b></div>
        <div class="flex items-center justify-between rounded-2xl bg-pink-50/80 border border-pink-100 p-3"><span class="text-sm font-bold text-slate-800">2. ${esc(right)}</span><b class="tabular-nums text-pink-600">${Number(roomData.scores?.ngoc || 0)} điểm</b></div>
      </div>
    </div>
    <div class="flex flex-col gap-2.5 sm:flex-row">
      <button data-action="replay" class="flex-1 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 px-5 py-3 text-sm font-extrabold text-white shadow-sm hover:opacity-95">↻ Chơi lại</button>
      <button data-action="leave-room" class="rounded-full border border-indigo-200 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-indigo-50">Rời phòng</button>
    </div>
  </div>`);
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
  if (soloMode) {
    const now = Date.now();
    if (roomData?.phase === "question" && now >= Number(roomData.questionDeadlineAt || 0)) {
      const role = currentRole();
      roomData.answers = { [role]: { choice: -1, correct: false, points: 0, answeredAtMs: now } };
      roomData.phase = "reveal";
      roomData.revealUntil = now + 1800;
      renderRoom();
    } else if (roomData?.phase === "reveal" && now >= Number(roomData.revealUntil || 0)) {
      const nextIndex = Number(roomData.currentIndex || 0) + 1;
      if (nextIndex >= speedQuestions().length) {
        roomData.status = "finished";
        roomData.phase = "finished";
        roomData.finishedAtMs = now;
      } else {
        roomData.currentIndex = nextIndex;
        roomData.phase = "question";
        roomData.answers = {};
        roomData.questionDeadlineAt = now + SPEED_SECONDS * 1000;
        roomData.revealUntil = null;
      }
      renderRoom();
    }
    return;
  }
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
  return submitSpeedResponse({ choice: choiceIndex }, questionIndex);
}

async function submitSpeedResponse(response, questionIndex) {
  const role = currentRole();
  if (!role || !roomId || !roomData || roomData.gameMode !== "speed") return;
  const questions = speedQuestions();
  const question = questions[questionIndex];
  if (!question) return;
  const evaluation = evaluateArenaResponse(question, response);
  if (evaluation.type === "true_false" && evaluation.answeredCount !== evaluation.totalStatements) throw new Error("Hãy chọn Đúng/Sai cho đủ các nhận định trước khi nộp.");
  if (evaluation.type === "short_answer" && !evaluation.responseText) throw new Error("Bạn chưa nhập câu trả lời ngắn.");
  const now = Date.now();
  const draftKey = answerDraftKey(questionIndex);
  if (soloMode) {
    if (roomData.phase !== "question" || Number(roomData.currentIndex) !== questionIndex || roomData.answers?.[role]) return;
    const points = Number(evaluation.points || 0);
    const answer = { ...evaluation, correct: !!evaluation.correct, points, answeredAtMs: now };
    roomData.answers = { [role]: answer };
    roomData.scores[role] = Number(roomData.scores?.[role] || 0) + points;
    if (evaluation.correct) roomData.correctCounts[role] = Number(roomData.correctCounts?.[role] || 0) + 1;
    roomData.phase = "reveal";
    roomData.revealUntil = now + 2200;
    delete answerDrafts[draftKey];
    renderRoom();
    return;
  }
  const ref = doc(db, "arena_rooms", roomId);
  let submitted = false;
  await runTransaction(db, async (transaction) => {
    submitted = false;
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    if (data.status !== "playing" || data.phase !== "question" || Number(data.currentIndex) !== questionIndex) return;
    if (now >= Number(data.questionDeadlineAt || 0) || data.answers?.[role]) return;
    const correct = !!evaluation.correct;
    let points = Number(evaluation.points || 0);
    let firstCorrectRole = data.firstCorrectRole || null;
    if (correct) {
      if (!firstCorrectRole) {
        firstCorrectRole = role;
        const timeLeft = Math.max(0, Number(data.questionDeadlineAt || now) - now);
        points += Math.min(30, Math.floor(timeLeft / 500));
      } else points = 60;
    }
    const answer = { ...evaluation, correct, points, answeredAtMs: now };
    const answers = { ...(data.answers || {}), [role]: answer };
    const scores = { nam: Number(data.scores?.nam || 0), ngoc: Number(data.scores?.ngoc || 0) };
    const correctCounts = { nam: Number(data.correctCounts?.nam || 0), ngoc: Number(data.correctCounts?.ngoc || 0) };
    scores[role] += points;
    if (correct) correctCounts[role] += 1;
    transaction.update(ref, { answers, scores, correctCounts, firstCorrectRole, updatedAt: serverTimestamp(), updatedAtMs: now });
    submitted = true;
  });
  if (submitted) delete answerDrafts[draftKey];
  else {
    matchNotice = "Câu này đã được trả lời hoặc thời gian đã hết.";
    matchNoticeUntil = Date.now() + 1800;
    renderRoom();
  }
}


async function submitStreakAnswer(choiceIndex, questionIndex) {
  return submitStreakResponse({ choice: choiceIndex }, questionIndex);
}

async function submitStreakResponse(response, questionIndex) {
  const role = currentRole();
  if (!role || !roomId || !roomData || roomData.gameMode !== "streak") return;
  const questions = speedQuestions();
  const question = questions[questionIndex];
  if (!question) return;
  const evaluation = evaluateArenaResponse(question, response);
  if (evaluation.type === "true_false" && evaluation.answeredCount !== evaluation.totalStatements) throw new Error("Hãy chọn Đúng/Sai cho đủ các nhận định trước khi nộp.");
  if (evaluation.type === "short_answer" && !evaluation.responseText) throw new Error("Bạn chưa nhập câu trả lời ngắn.");
  const now = Date.now();
  const draftKey = answerDraftKey(questionIndex);
  if (soloMode) {
    const mine = roomData.playerProgress?.[role];
    if (!mine || mine.completed || Number(mine.currentIndex || 0) !== questionIndex || mine.answers?.[questionIndex]) return;
    const correct = !!evaluation.correct;
    const nextStreak = correct ? Number(mine.streak || 0) + 1 : 0;
    const bonus = correct && nextStreak >= 3 ? (nextStreak - 2) * 2 : 0;
    const points = correct ? 100 + bonus : 0;
    const answers = { ...(mine.answers || {}), [questionIndex]: { ...evaluation, correct, points, bonus, answeredAtMs: now } };
    roomData.playerProgress[role] = { ...mine, score: Number(mine.score || 0) + points, correctCount: Number(mine.correctCount || 0) + (correct ? 1 : 0), streak: nextStreak, bestStreak: Math.max(Number(mine.bestStreak || 0), nextStreak), answers };
    roomData.scores[role] = roomData.playerProgress[role].score;
    roomData.correctCounts[role] = roomData.playerProgress[role].correctCount;
    roomData.streaks[role] = nextStreak;
    roomData.bestStreaks[role] = roomData.playerProgress[role].bestStreak;
    delete answerDrafts[draftKey];
    renderRoom();
    return;
  }
  const ref = doc(db, "arena_rooms", roomId);
  let submitted = false;
  await runTransaction(db, async (transaction) => {
    submitted = false;
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    if (data.status !== "playing" || data.gameMode !== "streak") return;
    const playerProgress = { nam: { ...(data.playerProgress?.nam || {}) }, ngoc: { ...(data.playerProgress?.ngoc || {}) } };
    const mine = { currentIndex: 0, score: 0, correctCount: 0, streak: 0, bestStreak: 0, completed: false, answers: {}, ...(playerProgress[role] || {}) };
    if (mine.completed || Number(mine.currentIndex || 0) !== questionIndex || mine.answers?.[questionIndex]) return;
    const correct = !!evaluation.correct;
    const nextStreak = correct ? Number(mine.streak || 0) + 1 : 0;
    const bonus = correct && nextStreak >= 3 ? (nextStreak - 2) * 2 : 0;
    const points = correct ? 100 + bonus : 0;
    const answers = { ...(mine.answers || {}), [questionIndex]: { ...evaluation, correct, points, bonus, answeredAtMs: now } };
    playerProgress[role] = { ...mine, score: Number(mine.score || 0) + points, correctCount: Number(mine.correctCount || 0) + (correct ? 1 : 0), streak: nextStreak, bestStreak: Math.max(Number(mine.bestStreak || 0), nextStreak), answers };
    const scores = { nam: Number(data.scores?.nam || 0), ngoc: Number(data.scores?.ngoc || 0) };
    const correctCounts = { nam: Number(data.correctCounts?.nam || 0), ngoc: Number(data.correctCounts?.ngoc || 0) };
    const streaks = { nam: Number(data.streaks?.nam || 0), ngoc: Number(data.streaks?.ngoc || 0) };
    const bestStreaks = { nam: Number(data.bestStreaks?.nam || 0), ngoc: Number(data.bestStreaks?.ngoc || 0) };
    scores[role] = playerProgress[role].score;
    correctCounts[role] = playerProgress[role].correctCount;
    streaks[role] = playerProgress[role].streak;
    bestStreaks[role] = playerProgress[role].bestStreak;
    transaction.update(ref, { playerProgress, scores, correctCounts, streaks, bestStreaks, updatedAt: serverTimestamp(), updatedAtMs: now });
    submitted = true;
  });
  if (submitted) delete answerDrafts[draftKey];
  else { matchNotice = "Câu này đã được trả lời hoặc lượt chơi vừa thay đổi."; matchNoticeUntil = Date.now() + 1800; renderRoom(); }
}

async function advanceStreakQuestion(questionIndex) {
  const role = currentRole();
  if (!role || !roomId || !roomData || roomData.gameMode !== "streak") return;
  const now = Date.now();
  if (soloMode) {
    const mine = roomData.playerProgress?.[role];
    if (!mine || mine.completed || Number(mine.currentIndex || 0) !== questionIndex || !mine.answers?.[questionIndex]) return;
    const nextIndex = questionIndex + 1;
    roomData.playerProgress[role] = { ...mine, currentIndex: nextIndex, completed: nextIndex >= Number(roomData.questionCount || speedQuestions().length) };
    if (roomData.playerProgress[role].completed) {
      roomData.status = "finished";
      roomData.phase = "finished";
      roomData.finishedAtMs = now;
    }
    renderRoom();
    return;
  }
  const ref = doc(db, "arena_rooms", roomId);
  let advanced = false;
  await runTransaction(db, async (transaction) => {
    advanced = false;
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) return;
    const data = snapshot.data();
    if (data.status !== "playing" || data.gameMode !== "streak") return;
    const playerProgress = { nam: { ...(data.playerProgress?.nam || {}) }, ngoc: { ...(data.playerProgress?.ngoc || {}) } };
    const mine = { currentIndex: 0, completed: false, answers: {}, ...(playerProgress[role] || {}) };
    if (mine.completed || Number(mine.currentIndex || 0) !== questionIndex || !mine.answers?.[questionIndex]) return;
    const total = Math.max(1, Number(data.questionCount || speedQuestions().length));
    const nextIndex = questionIndex + 1;
    playerProgress[role] = { ...mine, currentIndex: nextIndex, completed: nextIndex >= total };
    const allFinished = ["nam", "ngoc"].every((player) => playerProgress[player]?.completed);
    const update = { playerProgress, updatedAt: serverTimestamp(), updatedAtMs: now };
    if (allFinished) Object.assign(update, finishPatch({ ...data, playerProgress }, now));
    transaction.update(ref, update);
    advanced = true;
  });
  if (!advanced) { matchNotice = "Bạn cần trả lời và xem phản hồi câu hiện tại trước."; matchNoticeUntil = Date.now() + 1800; renderRoom(); }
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
    matchNotice = "Chưa đúng cặp, hãy thử lại!";
    matchNoticeUntil = Date.now() + 1400;
    renderRoom();
    return;
  }
  const allPairs = getRoomPairs();
  if (!allPairs[termIndex]) return;
  const roundIndex = Number(roomData.currentIndex || 0);
  const roundItems = matchingRound(roundIndex);
  if (!roundItems.some((item) => item.pairIndex === termIndex)) return;
  const now = Date.now();
  if (soloMode) {
    const existing = (roomData.matchedPairs || []).map(Number);
    if (existing.includes(termIndex)) return;
    const roundItems = matchingRound(Number(roomData.currentIndex || 0));
    if (!roundItems.some((item) => item.pairIndex === termIndex)) return;
    roomData.matchedPairs = [...existing, termIndex];
    roomData.scores[role] = Number(roomData.scores?.[role] || 0) + 50;
    roomData.correctCounts[role] = Number(roomData.correctCounts?.[role] || 0) + 1;
    const allPairs = getRoomPairs();
    if (roomData.matchedPairs.length >= allPairs.length) {
      roomData.status = "finished";
      roomData.phase = "finished";
      roomData.finishedAtMs = now;
    } else if (roundItems.every((item) => roomData.matchedPairs.includes(item.pairIndex))) {
      roomData.currentIndex = Number(roomData.currentIndex || 0) + 1;
    }
    matchNotice = "Ghép đúng! +50 điểm.";
    matchNoticeUntil = Date.now() + 1200;
    renderRoom();
    return;
  }
  const ref = doc(db, "arena_rooms", roomId);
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
  if (soloMode) return showLibrary();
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
      questionCount: Number(data.questionCount || 0),
      bestStreaks: data.bestStreaks || { nam: 0, ngoc: 0 },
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
  exitArenaFullscreen(false);
  soloMode = false;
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
