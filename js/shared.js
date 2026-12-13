import {
  db, collection, addDoc, updateDoc, doc,
  state, GAME_CATEGORIES, escapeText, formatDateTime, fileToDataUrl, fileToText, bindDropZone, openModal, triggerRender
} from "./store.js";
import { renderArena } from "./arena.js";

let chatExpanded = false;
let chatLimit = 25;
let preserveOlderChatAnchor = false;

function getAssignedTasksForActiveRole() {
  const role = state.activeRole === "ngoc" ? "ngoc" : "nam";
  const toTimestamp = (value) => {
    if (typeof value === "number") return value;
    if (value && typeof value.toMillis === "function") return value.toMillis();
    if (value instanceof Date) return value.getTime();
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return (state.assignments || [])
    .filter((item) => item.owner === role)
    .sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)) || toTimestamp(b.createdAt) - toTimestamp(a.createdAt));
}

function renderAssignedTaskOverview() {
  const role = state.activeRole === "ngoc" ? "ngoc" : "nam";
  const recipientName = role === "nam" ? (state.profile.namName || "Nam") : (state.profile.ngocName || "Ngọc");
  const tasks = getAssignedTasksForActiveRole();
  const pendingCount = tasks.filter((task) => !task.done).length;
  const countLabel = pendingCount > 99 ? "99+" : String(pendingCount);

  return `
    <section id="shared-assignment-overview" class="assignment-overview rounded-3xl border border-violet-100 bg-white/95 p-4 sm:p-5 shadow-sm scroll-mt-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-pink-100 text-xl">📝</span>
            <h2 class="text-base sm:text-lg font-black text-slate-900">Được giao nhiệm vụ</h2>
            <span class="assignment-pending-count ${pendingCount ? "is-pending" : "is-clear"}" aria-label="${pendingCount} nhiệm vụ chưa hoàn thành">${countLabel}</span>
          </div>
          <p class="mt-1 text-xs text-slate-500">Nhiệm vụ dành cho <b class="text-violet-700">${escapeText(recipientName)}</b> · cập nhật realtime với Góc Cá nhân.</p>
        </div>
        <button type="button" onclick="openSendAssignmentToPartnerModal()" class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:brightness-105 focus:outline-none focus:ring-2 focus:ring-violet-300">
          <span aria-hidden="true">＋</span> Giao bài nhanh cho đối phương
        </button>
      </div>
      ${tasks.length === 0 ? `
        <div class="rounded-2xl border border-dashed border-violet-200 bg-violet-50/50 px-4 py-7 text-center">
          <div class="text-2xl">🌷</div>
          <p class="mt-2 text-sm font-bold text-slate-700">Chưa có nhiệm vụ nào được giao cho ${escapeText(recipientName)}.</p>
          <p class="mt-1 text-xs text-slate-500">Khi đối phương giao bài, nhiệm vụ sẽ tự xuất hiện tại đây.</p>
        </div>
      ` : `
        <div class="assignment-task-grid" aria-label="Danh sách nhiệm vụ được giao">
          ${tasks.map((task) => {
            const done = Boolean(task.done);
            const isGame = task.assignmentType === "mini-game";
            const assignerName = task.assignedBy === "nam" ? (state.profile.namName || "Nam") : task.assignedBy === "ngoc" ? (state.profile.ngocName || "Ngọc") : "Chưa xác định";
            const taskType = isGame ? "🎮 Mini-game" : `📚 ${task.subject || "Bài tập"}`;
            const actionLabel = isGame ? "Chơi ngay" : "Mở bài";
            return `
              <article data-search-item="${escapeText(task.id)}" class="assignment-task-card ${done ? "is-done" : ""}">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="assignment-task-type ${isGame ? "game" : "study"}">${escapeText(taskType)}</span>
                    <span class="assignment-task-status ${done ? "done" : "pending"}">${done ? "✓ Đã hoàn thành" : "● Chưa hoàn thành"}</span>
                  </div>
                  <h3 class="mt-1.5 break-words text-sm font-extrabold ${done ? "text-slate-500 line-through" : "text-slate-900"}">${escapeText(task.title || (isGame ? task.gameTitle : "Nhiệm vụ mới"))}</h3>
                  ${isGame && task.gameTitle ? `<p class="mt-0.5 text-[11px] text-emerald-700">Trò chơi: ${escapeText(task.gameTitle)}</p>` : ""}
                  <p class="mt-1 text-[11px] text-slate-500">Người giao: <b class="font-bold text-slate-700">${escapeText(assignerName)}</b></p>
                </div>
                <div class="assignment-task-actions" onclick="event.stopPropagation()">
                  <button type="button" onclick="openAssignedTaskQuick('${escapeText(task.id)}')" class="assignment-task-open ${isGame ? "game" : ""}">${actionLabel}</button>
                  <button type="button" onclick="toggleAssignmentDone('${escapeText(task.id)}', ${!done})" class="assignment-task-toggle ${done ? "undo" : "complete"}">${done ? "Đánh dấu lại" : "✓ Hoàn thành"}</button>
                </div>
              </article>
            `;
          }).join("")}
        </div>
        <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
          <span>${tasks.length} nhiệm vụ · ${tasks.length - pendingCount} đã xong · ${pendingCount} còn lại</span>
          <button type="button" onclick="setActiveSpace('${role}')" class="font-bold text-violet-600 hover:text-violet-800">Mở Góc Cá nhân →</button>
        </div>
      `}
    </section>
  `;
}

window.openAssignedTaskQuick = (id) => {
  const task = (state.assignments || []).find((item) => item.id === id);
  if (!task) return;
  if (task.assignmentType === "mini-game") {
    if (typeof window.playAssignedGame === "function") window.playAssignedGame(task.gameId || "");
    return;
  }
  if (typeof window.handleAssignmentCardClick === "function") {
    window.handleAssignmentCardClick(id);
  } else if (typeof window.openAssignmentDetailModal === "function") {
    window.openAssignmentDetailModal(id);
  }
};

export function renderSharedSpace() {
  const filteredGames = state.selectedGameCategory === "Tất cả"
    ? state.games
    : state.games.filter(g => (g.category || "Khác") === state.selectedGameCategory);

  const visibleMessages = state.messages.slice(0, chatLimit);
  const hasMoreMessages = state.messages.length > chatLimit;
  const mobileCounts = window.getMobileHubBadgeCounts?.() || { unreadMessages: 0, waitingRooms: 0, pendingAssignments: 0 };

  const previousFeed = document.getElementById("chat-feed");
  const previousHeight = previousFeed?.scrollHeight || 0;
  const previousTop = previousFeed?.scrollTop || 0;
  const wasAtBottom = !previousFeed || previousHeight - previousTop - previousFeed.clientHeight < 64;
  const keepOlderAnchor = preserveOlderChatAnchor;
  const isMobileChat = Boolean(window.matchMedia?.("(max-width: 639px)").matches && document.body?.dataset?.mobileView === "chat");
  const mobileFeedWasAtBottom = Boolean(isMobileChat && (!previousFeed || previousHeight - previousTop - previousFeed.clientHeight < 72));
  const mobileAnchor = isMobileChat && keepOlderAnchor && previousFeed
    ? [...previousFeed.querySelectorAll("[data-search-item]")].map(el => ({ id: el.getAttribute("data-search-item"), top: el.getBoundingClientRect().top })).find(item => item.top < previousFeed.getBoundingClientRect().bottom && item.top > previousFeed.getBoundingClientRect().top)
    : null;
  preserveOlderChatAnchor = false;
  setTimeout(() => {
    const feed = document.getElementById("chat-feed");
    if (!feed) return;
    if (isMobileChat) {
      if (keepOlderAnchor && mobileAnchor) {
        const anchor = [...feed.querySelectorAll("[data-search-item]")].find(el => el.getAttribute("data-search-item") === mobileAnchor.id);
        if (anchor) feed.scrollTop += anchor.getBoundingClientRect().top - mobileAnchor.top;
      } else if (mobileFeedWasAtBottom) {
        feed.scrollTop = feed.scrollHeight;
      } else {
        feed.scrollTop = previousTop;
      }
      return;
    }
    if (wasAtBottom) feed.scrollTop = feed.scrollHeight;
    else if (keepOlderAnchor) feed.scrollTop = Math.max(0, previousTop + (feed.scrollHeight - previousHeight));
    else feed.scrollTop = previousTop;
  }, 0);

  return `
    <div class="space-y-6 mobile-shared-root">
      ${renderAssignedTaskOverview()}
      <section id="mobile-home-panel" class="mobile-home-panel space-y-4">
        <div class="mobile-home-title">
          <div class="min-w-0">
            <div class="text-[10px] font-extrabold tracking-[.16em] text-indigo-500 uppercase">♡ Không gian của hai bạn</div>
            <h1 class="mt-1 text-xl font-black tracking-tight text-slate-800">Hôm nay mình học gì?</h1>
            <p class="mt-1 text-xs leading-relaxed text-slate-500">Chọn nhanh một khu vực, không cần cuộn qua cả trang.</p>
          </div>
          <span class="shrink-0 rounded-full border border-indigo-100 bg-white px-3 py-1.5 text-[10px] font-extrabold text-indigo-600">Realtime ♡</span>
        </div>
        <div class="mobile-launch-grid">
          <button type="button" onclick="document.getElementById('shared-assignment-overview')?.scrollIntoView({behavior:'smooth',block:'start'})" class="mobile-launch-card">
            <span class="mobile-launch-icon bg-pink-100 text-pink-600">📝</span>
            <strong>Nhiệm vụ của tôi</strong><small>Xem bài được giao và tích hoàn thành</small>
            <b id="mobile-home-assignment-count" class="mobile-launch-pill ${mobileCounts.pendingAssignments > 0 ? '' : 'hidden'}">${mobileCounts.pendingAssignments > 99 ? '99+' : mobileCounts.pendingAssignments}</b>
          </button>
          <button type="button" onclick="setMobileHubView('chat')" class="mobile-launch-card">
            <span class="mobile-launch-icon bg-indigo-100 text-indigo-600">💬</span>
            <strong>Tin nhắn</strong><small>Trò chuyện và gửi bài cho nhau</small>
            <b id="mobile-home-message-count" class="mobile-launch-pill ${mobileCounts.unreadMessages > 0 ? '' : 'hidden'}">${mobileCounts.unreadMessages > 99 ? '99+' : mobileCounts.unreadMessages}</b>
          </button>
          <button type="button" onclick="setMobileHubView('arena')" class="mobile-launch-card">
            <span class="mobile-launch-icon bg-amber-100 text-amber-600">⚔️</span>
            <strong>Đấu trường</strong><small>Solo hoặc mở phòng thi đấu</small>
            <b id="mobile-home-room-count" class="mobile-launch-pill ${mobileCounts.waitingRooms > 0 ? '' : 'hidden'}">${mobileCounts.waitingRooms > 99 ? '99+' : mobileCounts.waitingRooms}</b>
          </button>
          <button type="button" onclick="setMobileHubView('games')" class="mobile-launch-card">
            <span class="mobile-launch-icon bg-emerald-100 text-emerald-600">🎮</span>
            <strong>Kho Mini-game</strong><small>${state.games.length} trò chơi đang có</small>
          </button>
          <button type="button" onclick="openSendAssignmentToPartnerModal()" class="mobile-launch-card">
            <span class="mobile-launch-icon bg-pink-100 text-pink-600">📝</span>
            <strong>Giao bài tập</strong><small>Giao bài học hoặc mini-game</small>
          </button>
        </div>
        <div class="rounded-2xl border border-white bg-gradient-to-r from-indigo-50 to-pink-50 p-3.5">
          <div class="mb-2 text-[11px] font-extrabold text-slate-700">Không gian cá nhân</div>
          <div class="mobile-personal-links">
            <button type="button" onclick="openMobilePersonalSpace('nam')" class="mobile-personal-link">🐬 Góc Nam <span class="float-right">→</span></button>
            <button type="button" onclick="openMobilePersonalSpace('ngoc')" class="mobile-personal-link">🐱 Góc Ngọc <span class="float-right">→</span></button>
          </div>
        </div>
      </section>

      <!-- Featured Realtime Study Battle Banner (Matching Reference UI) -->
      <div id="shared-arena-section" class="battle-banner sparkle-bg rounded-3xl p-5 sm:p-6 text-white relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div class="relative z-10 max-w-2xl">
          <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-extrabold tracking-wider uppercase mb-2.5">
            ⚔️ REALTIME STUDY BATTLE
          </div>
          <h2 class="text-xl sm:text-2xl font-black tracking-tight">Đấu trường học tập</h2>
          <p class="text-xs sm:text-sm font-bold text-indigo-100 mt-1">(Toán, Lý, Hóa, Anh, Sử, Sinh, Tin) · Đấu 2 người hoặc tự luyện solo</p>
          <p class="text-xs text-indigo-100/90 mt-1.5 leading-relaxed">
            Thi trả lời nhanh 15s/câu hoặc ghép cặp từ vựng/công thức • Hỗ trợ nhập đề từ file JSON.
          </p>
          <div class="mt-4 flex flex-wrap items-center gap-2.5">
            <button type="button" onclick="openLearningArena()" class="px-5 py-2.5 rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-fuchsia-500 hover:brightness-110 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-indigo-950/30 border border-white/25 flex items-center gap-2">
              <span>⚡</span>
              <span>Vào Đấu trường</span>
              <span>→</span>
            </button>
          </div>
        </div>
        <div class="relative z-10 hidden sm:flex flex-col items-center justify-center bg-white/10 border border-white/20 backdrop-blur-md rounded-2xl px-6 py-4 shrink-0">
          <div class="text-4xl drop-shadow">🏆</div>
          <span class="text-[11px] font-bold text-amber-200 mt-1.5">Thi đấu & Xếp hạng</span>
        </div>
      </div>

      <!-- 2-Column Main Interaction & Mini-Game Grid -->
      <div id="shared-interaction-grid" class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Left Column: Chat & Assignments -->
        <div id="shared-chat-section" class="lg:col-span-6 glass-card rounded-3xl p-4 sm:p-5 flex flex-col">
          <div class="border-b border-indigo-100/80 pb-3.5 mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-extrabold text-base text-slate-900 flex items-center gap-2 min-w-0">
                <button type="button" class="mobile-chat-back" onclick="setMobileHubView('home')" aria-label="Quay lại trang chủ" title="Quay lại">‹</button>
                <span class="w-7 h-7 rounded-xl bg-indigo-100 text-indigo-600 grid place-items-center text-sm shrink-0">💬</span>
                <span class="truncate">Tin nhắn</span>
              </h2>
              <p class="text-xs text-slate-500 mt-1">Trò chuyện riêng tư giữa hai bạn · gửi ảnh, file và giao nhiệm vụ.</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="toggleChatHeight()" class="px-3 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold">
                ${chatExpanded ? "Thu gọn" : "Mở rộng khung"}
              </button>
              <button onclick="openSendAssignmentToPartnerModal()" class="px-3 py-1.5 rounded-full bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-xs">
                Giao bài cho đối phương
              </button>
            </div>
          </div>

          <div id="chat-feed" role="log" aria-live="polite" aria-label="Cuộc trò chuyện" class="${chatExpanded ? 'h-[68vh] max-h-[540px]' : 'h-[52vh] max-h-[370px]'} min-h-[250px] overflow-y-auto overscroll-contain custom-scroll space-y-3 rounded-2xl bg-slate-50/80 p-3 pr-2 transition-all">
            ${hasMoreMessages ? `
              <div class="text-center pb-1">
                <button type="button" onclick="loadMoreChat()" class="px-3 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-[11px] font-bold text-indigo-600">
                  ↑ Xem thêm tin nhắn cũ hơn (còn ${state.messages.length - chatLimit} tin)
                </button>
              </div>
            ` : ""}
            ${visibleMessages.length === 0
              ? `<div class="h-full flex items-center justify-center text-xs text-slate-400">Chưa có tin nhắn hay file nào. Hãy bắt đầu trò chuyện!</div>`
              : [...visibleMessages].reverse().map(msg => {
                  const isNam = msg.sender === "nam";
                  const isMine = msg.sender === state.activeRole;
                  const senderName = isNam ? state.profile.namName : state.profile.ngocName;
                  const avatarSrc = isNam ? state.profile.namAvatar : state.profile.ngocAvatar;
                  const timeLabel = formatDateTime(msg.createdAt);
                  return `
                    <div data-search-item="${escapeText(msg.id)}" class="w-full flex ${isMine ? 'justify-end' : 'justify-start'} items-end gap-2">
                      ${!isMine ? (avatarSrc ? `<img src="${escapeText(avatarSrc)}" alt="" onerror="this.style.display='none'" class="w-8 h-8 rounded-full object-cover border border-white shadow-xs shrink-0" />` : `<div aria-hidden="true" class="w-8 h-8 rounded-full bg-gradient-to-br ${isNam ? 'from-sky-100 to-indigo-100 text-sky-700' : 'from-pink-100 to-fuchsia-100 text-pink-700'} border border-white shadow-xs shrink-0 grid place-items-center text-xs font-black">${escapeText(senderName.slice(0, 1) || '♡')}</div>`) : ""}
                      <div class="max-w-[86%] min-w-0">
                        ${!isMine ? `<div class="mb-1 ml-2 text-[10px] font-bold ${isNam ? 'text-sky-700' : 'text-pink-700'}">${escapeText(senderName)}</div>` : ""}
                        <div class="rounded-[1.35rem] ${isMine ? 'rounded-br-md bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm' : 'rounded-bl-md border border-slate-100 bg-white text-slate-800 shadow-xs'} px-3.5 py-2.5">
                          ${msg.text ? `<p class="text-sm whitespace-pre-line break-words leading-relaxed">${escapeText(msg.text)}</p>` : ""}
                          ${msg.imageData ? `<img loading="lazy" src="${msg.imageData}" alt="Ảnh đính kèm" class="mt-1 max-h-48 max-w-full rounded-xl border border-white/30 object-contain bg-white" />` : ""}
                          ${msg.fileData ? `<a href="${msg.fileData}" download="${escapeText(msg.fileName || 'file-gui')}" class="inline-flex mt-2 items-center gap-2 rounded-xl ${isMine ? 'bg-white/15 text-white border-white/20' : 'bg-indigo-50 text-indigo-700 border-indigo-100'} border px-3 py-2 text-xs font-bold">📎 ${escapeText(msg.fileName || 'Tệp đính kèm')} <span>↓</span></a>` : ""}
                        </div>
                        <div class="mt-1 flex ${isMine ? 'justify-end' : 'justify-start'} items-center gap-2 px-2 text-[10px] text-slate-400">
                          <span>${timeLabel || "Vừa gửi"}</span>
                          <button onclick="deleteDocItem('messages', '${msg.id}')" class="hover:text-rose-600">Xóa</button>
                        </div>
                      </div>
                    </div>
                  `;
                }).join("")
            }
          </div>

          <form id="chat-form" onsubmit="handleSendMessage(event)" class="pt-3.5 border-t border-indigo-100/80 mt-3.5 space-y-2">
            <div class="flex items-center gap-2 bg-white border border-indigo-100 rounded-2xl px-3 py-2 shadow-sm">
              <label class="cursor-pointer w-8 h-8 rounded-full hover:bg-indigo-100/70 text-indigo-600 grid place-items-center shrink-0" title="Gửi ảnh">
                🖼️
                <input id="chat-img-input" type="file" accept="image/*" class="hidden" onchange="updateAttachmentLabel()" />
              </label>
              <label class="cursor-pointer w-8 h-8 rounded-full hover:bg-indigo-100/70 text-indigo-600 grid place-items-center shrink-0" title="Đính kèm file">
                📎
                <input id="chat-file-input" type="file" class="hidden" onchange="updateAttachmentLabel()" />
              </label>
              <textarea id="chat-input" rows="1" maxlength="2000" onkeydown="handleChatComposerKeydown(event)" placeholder="Aa · Nhập tin nhắn..." aria-label="Nội dung tin nhắn" class="flex-1 min-h-10 max-h-28 resize-y bg-transparent !border-0 !shadow-none px-1.5 py-2 text-sm leading-5 focus:outline-none"></textarea>
              <button type="submit" class="w-10 h-10 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-sm font-bold shadow-sm hover:opacity-95 grid place-items-center shrink-0" title="Gửi">
                ➤
              </button>
            </div>
            <div id="chat-attach-label" class="text-[11px] font-semibold text-indigo-600 px-2 truncate"></div>
          </form>
        </div>

        <!-- Right Column: Mini-game Library -->
        <div id="shared-games-section" class="lg:col-span-6 glass-card rounded-3xl p-4 sm:p-5 flex flex-col">
          <div class="border-b border-indigo-100/80 pb-3.5 mb-3.5 flex items-center justify-between gap-2">
            <div>
              <h2 class="font-extrabold text-base text-slate-900 flex items-center gap-2">
                <span class="w-7 h-7 rounded-xl bg-emerald-100 text-emerald-600 grid place-items-center text-sm">🎮</span>
                <span>Kho Mini-game của 2 bạn</span>
              </h2>
              <p class="text-xs text-slate-500 mt-1">Chia theo danh mục rõ ràng • Chọn hoặc kéo thả file .html.</p>
            </div>
            <button onclick="openAddGameModal()" class="px-3.5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs shrink-0">
              + Thêm game
            </button>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 custom-scroll">
            ${["Tất cả", ...GAME_CATEGORIES].map(cat => {
              const active = state.selectedGameCategory === cat;
              return `<button type="button" onclick="setGameCategory('${cat}')" class="px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition ${active ? 'bg-indigo-600 text-white shadow-xs' : 'bg-indigo-50/70 text-slate-600 hover:bg-indigo-100/70'}">${cat}</button>`;
            }).join("")}
          </div>

          <div class="h-[415px] overflow-y-auto custom-scroll space-y-2.5 pr-1">
            ${filteredGames.length === 0
              ? `<div class="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 px-4">
                  <p>Chưa có mini-game nào trong mục "${escapeText(state.selectedGameCategory)}".</p>
                  <p class="mt-1">Bấm <strong>+ Thêm game</strong> để tạo câu hỏi hoặc chọn/kéo thả file <strong>.html</strong> vào.</p>
                </div>`
              : filteredGames.map(g => {
                  const icon = g.type === "quiz" ? "🧠" : (g.category || "").includes("Hóa") ? "🧪" : (g.category || "").includes("Sử") ? "📜" : "💻";
                  return `
                    <div data-search-item="${escapeText(g.id)}" class="p-3 rounded-2xl border border-indigo-100/80 bg-gradient-to-r from-white via-indigo-50/30 to-purple-50/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:shadow-md transition">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-100 to-purple-100 border border-indigo-200/60 grid place-items-center text-2xl shrink-0">
                          ${icon}
                        </div>
                        <div class="min-w-0">
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">${escapeText(g.category || "Khác")}</span>
                            <span class="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full ${g.type === 'quiz' ? 'bg-amber-100 text-amber-800' : 'bg-purple-100 text-purple-800'}">${g.type === 'quiz' ? '✦ ĐỐ VUI' : '⌘ HTML / JS'}</span>
                          </div>
                          <div class="font-extrabold text-sm text-slate-900 mt-1 min-w-0 break-words whitespace-normal [overflow-wrap:anywhere] leading-snug">${escapeText(g.title)}</div>
                          <div class="text-[11px] text-slate-400 mt-0.5">${g.type === 'quiz' ? 'Trò chơi câu hỏi nhanh' : 'Có thể mở rộng toàn màn hình'}</div>
                        </div>
                      </div>
                      <div class="flex w-full sm:w-auto items-center justify-end gap-1.5 shrink-0">
                        <button onclick="playGame('${g.id}')" class="px-3.5 py-2 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-extrabold shadow-xs hover:opacity-95">▶ Chơi</button>
                        <button onclick="openEditGameModal('${g.id}')" title="Đổi tên / sửa game" aria-label="Sửa mini-game" class="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 text-sm hover:bg-indigo-100">✎</button>
                        <button onclick="deleteDocItem('games', '${g.id}')" title="Xóa trò chơi" aria-label="Xóa trò chơi" class="w-8 h-8 rounded-full bg-rose-50 text-rose-500 text-sm hover:bg-rose-100">×</button>
                      </div>
                    </div>
                  `;
                }).join("")
            }
          </div>
        </div>
      </div>

      <!-- Bottom Bento Row: Quick Tools + Cute Inspirational Quote Card -->
      <div id="shared-extras-section" class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div class="lg:col-span-7 glass-card rounded-3xl p-4 sm:p-5">
          <h3 class="font-extrabold text-sm text-slate-900 mb-3.5 flex items-center gap-2">
            <span>🚀</span>
            <span>Công cụ nhanh</span>
          </h3>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button type="button" onclick="openLearningArena()" class="p-3.5 rounded-2xl bg-indigo-50/90 hover:bg-indigo-100/80 border border-indigo-100 flex flex-col items-center justify-center gap-2 text-center">
              <span class="w-10 h-10 rounded-2xl bg-indigo-600 text-white grid place-items-center text-lg shadow-xs">🏆</span>
              <span class="text-xs font-extrabold text-indigo-900 leading-tight">Đấu trường<br/>Solo & 2 người</span>
            </button>
            <button type="button" onclick="openAddGameModal()" class="p-3.5 rounded-2xl bg-emerald-50/90 hover:bg-emerald-100/80 border border-emerald-100 flex flex-col items-center justify-center gap-2 text-center">
              <span class="w-10 h-10 rounded-2xl bg-emerald-500 text-white grid place-items-center text-lg shadow-xs">🎮</span>
              <span class="text-xs font-extrabold text-emerald-900 leading-tight">Thêm<br/>Mini-game</span>
            </button>
            <button type="button" onclick="openSendAssignmentToPartnerModal()" class="p-3.5 rounded-2xl bg-amber-50/90 hover:bg-amber-100/80 border border-amber-100 flex flex-col items-center justify-center gap-2 text-center">
              <span class="w-10 h-10 rounded-2xl bg-amber-500 text-white grid place-items-center text-lg shadow-xs">📖</span>
              <span class="text-xs font-extrabold text-amber-900 leading-tight">Giao bài<br/>học tập</span>
            </button>
            <button type="button" onclick="document.getElementById('chat-input')?.focus()" class="p-3.5 rounded-2xl bg-pink-50/90 hover:bg-pink-100/80 border border-pink-100 flex flex-col items-center justify-center gap-2 text-center">
              <span class="w-10 h-10 rounded-2xl bg-pink-500 text-white grid place-items-center text-lg shadow-xs">💗</span>
              <span class="text-xs font-extrabold text-pink-900 leading-tight">Gửi<br/>tin nhắn</span>
            </button>
          </div>
        </div>

        <div class="lg:col-span-5 hero-banner sparkle-bg rounded-3xl p-5 sm:p-6 text-white flex items-center justify-between gap-4 relative overflow-hidden">
          <div class="relative z-10">
            <div class="text-2xl font-serif opacity-75 leading-none">“</div>
            <p class="text-base sm:text-lg font-extrabold italic leading-snug mt-1">
              Cùng nhau học tập,<br/>Cùng nhau trưởng thành!
            </p>
            <div class="mt-2 text-xs text-pink-200 tracking-widest">─── ♡ ───</div>
          </div>
          <div class="relative z-10 w-20 h-20 rounded-3xl bg-white/15 border border-white/25 backdrop-blur-md grid place-items-center text-4xl shrink-0 shadow-inner">
            🐱💤
          </div>
        </div>
      </div>
    </div>
  `;
}

window.openLearningArena = () => {
  if (window.matchMedia?.("(max-width: 639px)").matches && typeof window.setMobileHubView === "function") {
    window.setMobileHubView("arena");
    return;
  }
  renderArena();
};

window.toggleChatHeight = () => {
  chatExpanded = !chatExpanded;
  triggerRender();
};

window.loadMoreChat = () => {
  preserveOlderChatAnchor = true;
  chatLimit += 25;
  triggerRender();
};

window.setGameCategory = (cat) => {
  state.selectedGameCategory = cat;
  triggerRender();
};

window.updateAttachmentLabel = () => {
  const img = document.getElementById("chat-img-input")?.files?.[0];
  const file = document.getElementById("chat-file-input")?.files?.[0];
  const lbl = document.getElementById("chat-attach-label");
  const parts = [];
  if (img) parts.push("Ảnh: " + img.name);
  if (file) parts.push("File: " + file.name);
  if (lbl) lbl.textContent = parts.join(" | ");
};

window.handleChatComposerKeydown = (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    const form = document.getElementById("chat-form");
    if (form?.requestSubmit) form.requestSubmit();
    else form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  }
};

window.handleSendMessage = async (e) => {
  e.preventDefault();
  const input = document.getElementById("chat-input");
  const imgInput = document.getElementById("chat-img-input");
  const fileInput = document.getElementById("chat-file-input");
  const text = (input?.value || "").trim();
  const imgFile = imgInput?.files?.[0];
  const docFile = fileInput?.files?.[0];

  if (!text && !imgFile && !docFile) return;
  const attachmentBytes = (imgFile?.size || 0) + (docFile?.size || 0);
  // Firestore documents are limited to 1 MiB; base64 adds roughly one-third overhead.
  if (attachmentBytes > 500 * 1024) {
    alert("Tổng dung lượng ảnh và tệp đính kèm tối đa 500 KB mỗi tin nhắn để tránh lỗi lưu dữ liệu.");
    return;
  }

  try {
    const imageData = imgFile ? await fileToDataUrl(imgFile) : "";
    const fileData = docFile ? await fileToDataUrl(docFile) : "";
    await addDoc(collection(db, "messages"), {
      sender: state.activeRole,
      text,
      imageData,
      fileName: docFile ? docFile.name : "",
      fileData,
      createdAt: Date.now()
    });
    input.value = "";
    imgInput.value = "";
    fileInput.value = "";
    document.getElementById("chat-attach-label").textContent = "";
  } catch (err) {
    alert(err.message);
  }
};

window.openAddGameModal = () => {
  openModal(`
    <div class="mb-4">
      <div class="text-[10px] font-bold tracking-[.18em] text-indigo-500">COUPLE STUDY ARCADE</div>
      <h3 class="font-extrabold text-xl mt-1">Thêm mini-game mới</h3>
      <p class="text-xs text-slate-500 mt-1">Chọn file .html (trên điện thoại hoặc máy tính), kéo thả file, hoặc dán mã HTML.</p>
    </div>
    <form id="add-game-form" onsubmit="submitGame(event)" class="space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1.5">Tên trò chơi</label>
          <input name="title" required maxlength="80" placeholder="Ví dụ: Đua thuyền tình yêu" class="w-full px-3.5 py-2.5 rounded-xl border text-sm" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1.5">Danh mục</label>
          <select name="category" class="w-full px-3.5 py-2.5 rounded-xl border text-sm">
            ${GAME_CATEGORIES.map(cat => `<option value="${cat}">${cat}</option>`).join("")}
          </select>
        </div>
      </div>

      <div>
        <label class="block text-xs font-semibold text-slate-600 mb-1.5">Loại trò chơi</label>
        <select name="type" onchange="toggleGameTypeFields(this.value)" class="w-full px-3.5 py-2.5 rounded-xl border text-sm">
          <option value="embed">⌘ Nhúng mã HTML / CSS / JS</option>
          <option value="quiz">✦ Game đố vui nhanh</option>
        </select>
      </div>

      <div id="game-field-quiz" class="hidden space-y-3 rounded-2xl border border-amber-100 bg-amber-50/50 p-4">
        <div class="text-xs font-bold text-amber-800">THIẾT LẬP CÂU ĐỐ</div>
        <input name="qText" placeholder="Câu hỏi đố..." class="w-full px-3 py-2.5 rounded-xl border text-sm" />
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input name="optA" placeholder="Đáp án A" class="w-full px-3 py-2.5 rounded-xl border text-sm" />
          <input name="optB" placeholder="Đáp án B" class="w-full px-3 py-2.5 rounded-xl border text-sm" />
        </div>
        <select name="correct" class="w-full px-3 py-2.5 rounded-xl border text-sm">
          <option value="A">Đáp án đúng là A</option>
          <option value="B">Đáp án đúng là B</option>
        </select>
      </div>

      <div id="game-field-embed" class="space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
        <div id="game-html-drop-zone" class="drop-zone text-xs text-indigo-900 space-y-2">
          <p class="font-bold">Kéo thả file .html (trên PC) hoặc bấm chọn file bên dưới</p>
          <label class="inline-block cursor-pointer px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-xs">
            Chọn file .html từ thiết bị
            <input id="game-html-file-input" type="file" accept=".html,.htm,text/html" class="hidden" onchange="handlePickGameHtmlFile(event)" />
          </label>
          <p id="game-html-drop-status" class="text-[11px] text-indigo-600">Tự động nhận tên game và nội dung mã HTML</p>
        </div>
        <div class="flex items-center justify-between gap-2">
          <label class="text-xs font-bold text-indigo-800">MÃ NGUỒN TRÒ CHƠI</label>
          <span class="text-[10px] text-indigo-500">HTML · CSS · JavaScript</span>
        </div>
        <textarea name="htmlCode" rows="10" spellcheck="false" autocomplete="off" placeholder="Chọn file .html ở trên hoặc dán mã HTML hoàn chỉnh vào đây..." class="game-code-editor w-full px-3.5 py-3 rounded-xl text-xs"></textarea>
      </div>

      <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
        <button type="button" onclick="closeModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold">Hủy</button>
        <button type="submit" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-sm font-bold shadow-sm">Lưu mini-game ✦</button>
      </div>
    </form>
  `);

  const applyHtmlFile = async (file) => {
    const htmlContent = await fileToText(file);
    const form = document.getElementById("add-game-form");
    if (form) {
      form.type.value = "embed";
      window.toggleGameTypeFields("embed");
      form.htmlCode.value = htmlContent;
      if (!form.title.value.trim()) {
        const titleMatch = htmlContent.match(/<title[^>]*>([^<]+)<\/title>/i);
        form.title.value = (titleMatch?.[1] || file.name.replace(/\.[^/.]+$/, "")).trim();
      }
    }
    const statusEl = document.getElementById("game-html-drop-status");
    if (statusEl) statusEl.textContent = "Đã nạp file HTML: " + file.name;
  };

  window.handlePickGameHtmlFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      await applyHtmlFile(file);
    } catch (err) {
      alert(err.message);
    }
  };

  bindDropZone("game-html-drop-zone", applyHtmlFile);
};

window.toggleGameTypeFields = (val) => {
  document.getElementById("game-field-quiz")?.classList.toggle("hidden", val !== "quiz");
  document.getElementById("game-field-embed")?.classList.toggle("hidden", val !== "embed");
};

window.submitGame = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const type = fd.get("type");
  const category = fd.get("category") || "Khác";
  const payload = {
    title: fd.get("title"),
    category,
    type,
    owner: state.activeRole,
    createdAt: Date.now()
  };
  if (type === "quiz") {
    payload.quizData = {
      qText: fd.get("qText") || "Câu hỏi trống",
      optA: fd.get("optA") || "A",
      optB: fd.get("optB") || "B",
      correct: fd.get("correct") || "A"
    };
  } else {
    payload.htmlCode = fd.get("htmlCode") || "";
  }
  await addDoc(collection(db, "games"), payload);
  window.closeModal();
};

window.openEditGameModal = (id) => {
  const game = state.games.find((item) => item.id === id);
  if (!game) return;
  openModal(`
    <div class="space-y-3">
      <div><p class="text-[10px] font-bold tracking-widest text-indigo-500">COUPLE STUDY ARCADE</p><h3 class="mt-1 text-lg font-extrabold">Đổi tên mini-game</h3></div>
      <form onsubmit="saveGameEdits(event, '${escapeText(id)}')" class="space-y-3">
        <label class="block text-xs font-semibold text-slate-600">Tên hiển thị</label>
        <input name="title" required maxlength="80" value="${escapeText(game.title || '')}" class="w-full rounded-xl border px-3 py-2.5 text-sm" />
        <label class="block text-xs font-semibold text-slate-600">Danh mục</label>
        <select name="category" class="w-full rounded-xl border px-3 py-2.5 text-sm">${GAME_CATEGORIES.map((cat) => `<option value="${escapeText(cat)}" ${(game.category || 'Khác') === cat ? 'selected' : ''}>${escapeText(cat)}</option>`).join('')}</select>
        <div class="flex justify-end gap-2 pt-2"><button type="button" onclick="closeModal()" class="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold">Hủy</button><button type="submit" class="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white">Lưu thay đổi</button></div>
      </form>
    </div>
  `);
};

window.saveGameEdits = async (event, id) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const title = String(formData.get('title') || '').trim();
  const category = String(formData.get('category') || 'Khác');
  if (!title) return alert('Vui lòng nhập tên mini-game.');
  try {
    await updateDoc(doc(db, 'games', id), { title, category, updatedAt: Date.now(), updatedBy: state.activeRole });
    window.closeModal();
  } catch (error) {
    alert('Không thể cập nhật mini-game: ' + (error?.message || error));
  }
};

window.answerQuiz = (isCorrect) => {
  alert(isCorrect ? "Chính xác! Giỏi quá ♥" : "Chưa đúng rồi, thử lại nhé!");
};

window.playGame = (id) => {
  const g = state.games.find(x => x.id === id);
  if (!g) return;

  if (g.type === "quiz") {
    const q = g.quizData || {};
    openModal(`
      <div class="text-center py-2">
        <div class="text-[10px] tracking-[.2em] font-bold text-indigo-500">MINI QUIZ • ${escapeText(g.category || "Khác")}</div>
        <h3 class="font-extrabold text-xl mt-2 mb-4">${escapeText(g.title)}</h3>
        <p class="font-semibold text-base leading-relaxed mb-5">${escapeText(q.qText || "Câu hỏi")}</p>
        <div class="space-y-3">
          <button onclick="answerQuiz(${q.correct === 'A'})" class="w-full text-left px-4 py-3.5 rounded-xl border border-indigo-100 bg-indigo-50/60 hover:bg-indigo-100 text-sm font-medium">A. ${escapeText(q.optA || "A")}</button>
          <button onclick="answerQuiz(${q.correct === 'B'})" class="w-full text-left px-4 py-3.5 rounded-xl border border-pink-100 bg-pink-50/60 hover:bg-pink-100 text-sm font-medium">B. ${escapeText(q.optB || "B")}</button>
        </div>
        <div class="flex justify-end mt-5">
          <button onclick="closeModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 text-sm font-semibold">Đóng</button>
        </div>
      </div>
    `);
  } else {
    const player = document.getElementById("game-player");
    const shell = document.getElementById("game-player-shell");
    const frame = document.getElementById("game-player-frame");
    const title = document.getElementById("game-player-title");
    if (!player || !shell || !frame || !title) return;

    title.textContent = g.title || "Mini-game";
    frame.srcdoc = g.htmlCode || "<!doctype html><html lang='vi'><body style='font-family:system-ui;padding:2rem;color:#555'>Trò chơi này chưa có mã HTML.</body></html>";
    shell.classList.remove("is-fullscreen");
    player.classList.remove("hidden");
    player.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    const fullscreenButton = document.getElementById("game-fullscreen-btn");
    if (fullscreenButton) fullscreenButton.textContent = "⛶ Toàn màn hình";
  }
};

window.toggleGameFullscreen = async () => {
  const shell = document.getElementById("game-player-shell");
  if (!shell) return;
  const button = document.getElementById("game-fullscreen-btn");
  try {
    if (document.fullscreenElement === shell) {
      await document.exitFullscreen();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
      await shell.requestFullscreen();
    } else if (shell.requestFullscreen) {
      await shell.requestFullscreen();
    } else {
      shell.classList.toggle("is-fullscreen");
    }
  } catch (_) {
    shell.classList.toggle("is-fullscreen");
  }
  if (button) {
    const isFull = document.fullscreenElement === shell || shell.classList.contains("is-fullscreen");
    button.textContent = isFull ? "↙ Thu nhỏ" : "⛶ Toàn màn hình";
  }
};

window.closeGamePlayer = async () => {
  const player = document.getElementById("game-player");
  const shell = document.getElementById("game-player-shell");
  const frame = document.getElementById("game-player-frame");
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch (_) {}
  }
  shell?.classList.remove("is-fullscreen");
  if (frame) frame.srcdoc = "";
  if (player) {
    player.classList.add("hidden");
    player.setAttribute("aria-hidden", "true");
  }
  document.body.style.overflow = "";
};

document.addEventListener("fullscreenchange", () => {
  const shell = document.getElementById("game-player-shell");
  const button = document.getElementById("game-fullscreen-btn");
  if (!shell || !button) return;
  const isFull = document.fullscreenElement === shell || shell.classList.contains("is-fullscreen");
  button.textContent = isFull ? "↙ Thu nhỏ" : "⛶ Toàn màn hình";
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const player = document.getElementById("game-player");
  if (!player || player.classList.contains("hidden")) return;
  if (!document.fullscreenElement) window.closeGamePlayer();
});
