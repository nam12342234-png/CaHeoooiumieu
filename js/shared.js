import {
  db, collection, addDoc,
  state, GAME_CATEGORIES, escapeText, formatDateTime, fileToDataUrl, fileToText, bindDropZone, openModal, triggerRender
} from "./store.js";
import { renderArena } from "./arena.js";

let chatExpanded = false;
let chatLimit = 25;

export function renderSharedSpace() {
  const filteredGames = state.selectedGameCategory === "Tất cả"
    ? state.games
    : state.games.filter(g => (g.category || "Khác") === state.selectedGameCategory);

  const visibleMessages = state.messages.slice(0, chatLimit);
  const hasMoreMessages = state.messages.length > chatLimit;

  setTimeout(() => {
    const feed = document.getElementById("chat-feed");
    if (feed) feed.scrollTop = feed.scrollHeight;
  }, 0);

  return `
    <div class="space-y-6">
      <!-- Featured Realtime Study Battle Banner (Matching Reference UI) -->
      <div class="battle-banner sparkle-bg rounded-3xl p-5 sm:p-6 text-white relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div class="relative z-10 max-w-2xl">
          <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-extrabold tracking-wider uppercase mb-2.5">
            ⚔️ REALTIME STUDY BATTLE
          </div>
          <h2 class="text-xl sm:text-2xl font-black tracking-tight">Đấu trường học tập 2 người</h2>
          <p class="text-xs sm:text-sm font-bold text-indigo-100 mt-1">(Toán, Lý, Hóa, Anh, Sử, Sinh, Tin)</p>
          <p class="text-xs text-indigo-100/90 mt-1.5 leading-relaxed">
            Thi trả lời nhanh 15s/câu hoặc ghép cặp từ vựng/công thức • Hỗ trợ nhập đề từ file JSON.
          </p>
          <div class="mt-4 flex flex-wrap items-center gap-2.5">
            <button type="button" onclick="openLearningArena()" class="px-5 py-2.5 rounded-full bg-gradient-to-r from-indigo-500 via-purple-500 to-fuchsia-500 hover:brightness-110 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-indigo-950/30 border border-white/25 flex items-center gap-2">
              <span>⚡</span>
              <span>Vào Đấu trường 2 người</span>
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
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Left Column: Chat & Assignments -->
        <div class="lg:col-span-6 glass-card rounded-3xl p-4 sm:p-5 flex flex-col">
          <div class="border-b border-indigo-100/80 pb-3.5 mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-extrabold text-base text-slate-900 flex items-center gap-2">
                <span class="w-7 h-7 rounded-xl bg-indigo-100 text-indigo-600 grid place-items-center text-sm">🕒</span>
                <span>Góc tương tác & Gửi bài tập chung</span>
              </h2>
              <p class="text-xs text-slate-500 mt-1">Tự cuộn xuống tin mới nhất • Gửi ảnh, file hoặc giao bài tập.</p>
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

          <div id="chat-feed" class="${chatExpanded ? 'h-[540px]' : 'h-[370px]'} overflow-y-auto custom-scroll space-y-2.5 pr-1 transition-all">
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
                  const senderName = isNam ? state.profile.namName : state.profile.ngocName;
                  const avatarSrc = isNam ? state.profile.namAvatar : state.profile.ngocAvatar;
                  const timeLabel = formatDateTime(msg.createdAt);
                  return `
                    <div class="p-3 rounded-2xl ${isNam ? 'bg-sky-50/85 border border-sky-100' : 'bg-pink-50/85 border border-pink-100'} flex items-start gap-2.5">
                      <img src="${escapeText(avatarSrc || '')}" onerror="this.style.display='none'" class="w-8 h-8 rounded-full object-cover border border-white shadow-xs shrink-0 mt-0.5" />
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center justify-between gap-2 text-xs mb-1">
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-extrabold ${isNam ? 'text-sky-700' : 'text-pink-700'}">${escapeText(senderName)}</span>
                            ${timeLabel ? `<span class="text-[11px] text-slate-400">• ${timeLabel}</span>` : ""}
                          </div>
                          <button onclick="deleteDocItem('messages', '${msg.id}')" class="px-2 py-0.5 rounded-full bg-white/80 text-[11px] text-slate-400 hover:text-rose-600 border border-slate-100">Xóa</button>
                        </div>
                        ${msg.text ? `<p class="text-sm text-slate-800 whitespace-pre-line leading-relaxed">${escapeText(msg.text)}</p>` : ""}
                        ${msg.imageData ? `<img src="${msg.imageData}" class="mt-2 max-h-40 rounded-xl border object-contain bg-white" />` : ""}
                        ${msg.fileData ? `<a href="${msg.fileData}" download="${escapeText(msg.fileName || 'file-gui')}" class="inline-block mt-2 px-3 py-1.5 rounded-xl bg-white border border-indigo-100 text-xs font-bold text-indigo-700 shadow-2xs">📎 Tải file: ${escapeText(msg.fileName || 'Tệp đính kèm')}</a>` : ""}
                      </div>
                    </div>
                  `;
                }).join("")
            }
          </div>

          <form id="chat-form" onsubmit="handleSendMessage(event)" class="pt-3.5 border-t border-indigo-100/80 mt-3.5 space-y-2">
            <div class="flex items-center gap-2 bg-slate-50/90 border border-indigo-100 rounded-full px-3 py-1.5">
              <label class="cursor-pointer w-8 h-8 rounded-full hover:bg-indigo-100/70 text-indigo-600 grid place-items-center shrink-0" title="Gửi ảnh">
                🖼️
                <input id="chat-img-input" type="file" accept="image/*" class="hidden" onchange="updateAttachmentLabel()" />
              </label>
              <label class="cursor-pointer w-8 h-8 rounded-full hover:bg-indigo-100/70 text-indigo-600 grid place-items-center shrink-0" title="Đính kèm file">
                📎
                <input id="chat-file-input" type="file" class="hidden" onchange="updateAttachmentLabel()" />
              </label>
              <input id="chat-input" type="text" placeholder="Nhập tin nhắn hoặc lời nhắc..." class="flex-1 bg-transparent !border-0 !shadow-none px-1.5 py-1.5 text-sm focus:outline-none" />
              <button type="submit" class="w-9 h-9 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-sm font-bold shadow-sm hover:opacity-95 grid place-items-center shrink-0" title="Gửi">
                ➤
              </button>
            </div>
            <div id="chat-attach-label" class="text-[11px] font-semibold text-indigo-600 px-2 truncate"></div>
          </form>
        </div>

        <!-- Right Column: Mini-game Library -->
        <div class="lg:col-span-6 glass-card rounded-3xl p-4 sm:p-5 flex flex-col">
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
                    <div class="p-3 rounded-2xl border border-indigo-100/80 bg-gradient-to-r from-white via-indigo-50/30 to-purple-50/30 flex items-center justify-between gap-3 hover:shadow-md transition">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-100 to-purple-100 border border-indigo-200/60 grid place-items-center text-2xl shrink-0">
                          ${icon}
                        </div>
                        <div class="min-w-0">
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">${escapeText(g.category || "Khác")}</span>
                            <span class="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full ${g.type === 'quiz' ? 'bg-amber-100 text-amber-800' : 'bg-purple-100 text-purple-800'}">${g.type === 'quiz' ? '✦ ĐỐ VUI' : '⌘ HTML / JS'}</span>
                          </div>
                          <div class="font-extrabold text-sm text-slate-900 mt-1 truncate">${escapeText(g.title)}</div>
                          <div class="text-[11px] text-slate-400 mt-0.5">${g.type === 'quiz' ? 'Trò chơi câu hỏi nhanh' : 'Có thể mở rộng toàn màn hình'}</div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button onclick="playGame('${g.id}')" class="px-3.5 py-2 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-extrabold shadow-xs hover:opacity-95">▶ Chơi</button>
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
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div class="lg:col-span-7 glass-card rounded-3xl p-4 sm:p-5">
          <h3 class="font-extrabold text-sm text-slate-900 mb-3.5 flex items-center gap-2">
            <span>🚀</span>
            <span>Công cụ nhanh</span>
          </h3>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button type="button" onclick="openLearningArena()" class="p-3.5 rounded-2xl bg-indigo-50/90 hover:bg-indigo-100/80 border border-indigo-100 flex flex-col items-center justify-center gap-2 text-center">
              <span class="w-10 h-10 rounded-2xl bg-indigo-600 text-white grid place-items-center text-lg shadow-xs">🏆</span>
              <span class="text-xs font-extrabold text-indigo-900 leading-tight">Đấu trường<br/>2 người</span>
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
  renderArena();
};

window.toggleChatHeight = () => {
  chatExpanded = !chatExpanded;
  triggerRender();
};

window.loadMoreChat = () => {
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

window.handleSendMessage = async (e) => {
  e.preventDefault();
  const input = document.getElementById("chat-input");
  const imgInput = document.getElementById("chat-img-input");
  const fileInput = document.getElementById("chat-file-input");
  const text = (input?.value || "").trim();
  const imgFile = imgInput?.files?.[0];
  const docFile = fileInput?.files?.[0];

  if (!text && !imgFile && !docFile) return;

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
