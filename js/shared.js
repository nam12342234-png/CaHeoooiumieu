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
      <!-- Banner mở nhanh Đấu trường học tập 2 người -->
      <div class="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-fuchsia-50 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <div class="text-[11px] font-extrabold tracking-wider text-indigo-600 uppercase">Realtime Study Battle</div>
          <h2 class="font-extrabold text-base text-slate-900">Đấu trường học tập 2 người (Toán, Lý, Hóa, Anh, Sử, Sinh, Tin)</h2>
          <p class="text-xs text-slate-600 mt-0.5">Thi trả lời nhanh 15s/câu hoặc ghép cặp từ vựng/công thức • Hỗ trợ nhập đề từ file JSON.</p>
        </div>
        <button type="button" onclick="openLearningArena()" class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white text-xs sm:text-sm font-bold shadow hover:opacity-95 shrink-0">
          🏆 Vào Đấu trường 2 người
        </button>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col">
          <div class="border-b border-slate-100 pb-3 mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-bold text-base">Góc tương tác & Gửi bài tập chung</h2>
              <p class="text-xs text-slate-500">Tự cuộn xuống tin mới nhất • Gửi ảnh, file hoặc giao bài tập.</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="toggleChatHeight()" class="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold">
                ${chatExpanded ? "Thu gọn khung" : "Mở rộng khung"}
              </button>
              <button onclick="openSendAssignmentToPartnerModal()" class="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700">
                Giao bài cho đối phương
              </button>
            </div>
          </div>

          <div id="chat-feed" class="${chatExpanded ? 'h-[560px]' : 'h-[360px]'} overflow-y-auto custom-scroll space-y-2.5 pr-1 transition-all">
            ${hasMoreMessages ? `
              <div class="text-center pb-1">
                <button type="button" onclick="loadMoreChat()" class="px-3 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-600">
                  ↑ Xem thêm tin nhắn cũ hơn (còn ${state.messages.length - chatLimit} tin)
                </button>
              </div>
            ` : ""}
            ${visibleMessages.length === 0
              ? `<div class="h-full flex items-center justify-center text-xs text-slate-400">Chưa có tin nhắn hay file nào. Hãy bắt đầu trò chuyện!</div>`
              : [...visibleMessages].reverse().map(msg => {
                  const isNam = msg.sender === "nam";
                  const senderName = isNam ? state.profile.namName : state.profile.ngocName;
                  const timeLabel = formatDateTime(msg.createdAt);
                  return `
                    <div class="p-2.5 rounded-2xl ${isNam ? 'bg-sky-50 border border-sky-100' : 'bg-pink-50 border border-pink-100'}">
                      <div class="flex items-center justify-between gap-2 text-xs mb-1">
                        <div class="flex items-center gap-2 flex-wrap">
                          <span class="font-bold ${isNam ? 'text-sky-700' : 'text-pink-700'}">${escapeText(senderName)}</span>
                          ${timeLabel ? `<span class="text-[11px] text-slate-400">${timeLabel}</span>` : ""}
                        </div>
                        <button onclick="deleteDocItem('messages', '${msg.id}')" class="text-[11px] text-slate-400 hover:text-rose-600">Xóa</button>
                      </div>
                      ${msg.text ? `<p class="text-sm text-slate-800 whitespace-pre-line">${escapeText(msg.text)}</p>` : ""}
                      ${msg.imageData ? `<img src="${msg.imageData}" class="mt-2 max-h-40 rounded-xl border object-contain bg-white" />` : ""}
                      ${msg.fileData ? `<a href="${msg.fileData}" download="${escapeText(msg.fileName || 'file-gui')}" class="inline-block mt-2 px-3 py-1.5 rounded-lg bg-white border text-xs font-semibold text-sky-700">Tải file: ${escapeText(msg.fileName || 'Tệp đính kèm')}</a>` : ""}
                    </div>
                  `;
                }).join("")
            }
          </div>

          <form id="chat-form" onsubmit="handleSendMessage(event)" class="pt-3 border-t border-slate-100 mt-3 space-y-2">
            <div class="flex items-center gap-2">
              <input id="chat-input" type="text" placeholder="Nhập tin nhắn hoặc lời nhắc..." class="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400" />
              <button type="submit" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">Gửi</button>
            </div>
            <div class="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <label class="cursor-pointer px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200">
                Gửi ảnh
                <input id="chat-img-input" type="file" accept="image/*" class="hidden" onchange="updateAttachmentLabel()" />
              </label>
              <label class="cursor-pointer px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200">
                Gửi file
                <input id="chat-file-input" type="file" class="hidden" onchange="updateAttachmentLabel()" />
              </label>
              <span id="chat-attach-label" class="text-slate-400 truncate"></span>
            </div>
          </form>
        </div>

        <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col">
          <div class="border-b border-slate-100 pb-3 mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 class="font-bold text-base">Kho Mini-game của 2 bạn</h2>
              <p class="text-xs text-slate-500">Chia theo danh mục rõ ràng • Chọn hoặc kéo thả file .html.</p>
            </div>
            <button onclick="openAddGameModal()" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shrink-0">
              + Thêm game
            </button>
          </div>

          <div class="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 custom-scroll">
            ${["Tất cả", ...GAME_CATEGORIES].map(cat => {
              const active = state.selectedGameCategory === cat;
              return `<button type="button" onclick="setGameCategory('${cat}')" class="px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition ${active ? 'bg-violet-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">${cat}</button>`;
            }).join("")}
          </div>

          <div class="h-[400px] overflow-y-auto custom-scroll space-y-2.5 pr-1">
            ${filteredGames.length === 0
              ? `<div class="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 px-4">
                  <p>Chưa có mini-game nào trong mục "${escapeText(state.selectedGameCategory)}".</p>
                  <p class="mt-1">Bấm <strong>+ Thêm game</strong> để tạo câu hỏi hoặc chọn/kéo thả file <strong>.html</strong> vào.</p>
                </div>`
              : filteredGames.map(g => `
                  <div class="p-3.5 rounded-xl border border-slate-200 bg-gradient-to-br from-white to-violet-50/60 flex items-center justify-between gap-3 hover:shadow-md transition">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">${escapeText(g.category || "Khác")}</span>
                        <span class="text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full ${g.type === 'quiz' ? 'bg-amber-100 text-amber-800' : 'bg-violet-100 text-violet-800'}">${g.type === 'quiz' ? '✦ ĐỐ VUI' : '⌘ HTML / JS'}</span>
                      </div>
                      <div class="font-bold text-sm mt-1.5 truncate">${escapeText(g.title)}</div>
                      <div class="text-[11px] text-slate-400 mt-0.5">${g.type === 'quiz' ? 'Trò chơi câu hỏi nhanh' : 'Có thể mở rộng toàn màn hình'}</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button onclick="playGame('${g.id}')" class="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold shadow-sm hover:shadow-md">▶ Chơi</button>
                      <button onclick="deleteDocItem('games', '${g.id}')" title="Xóa trò chơi" aria-label="Xóa trò chơi" class="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 text-sm hover:bg-rose-100">×</button>
                    </div>
                  </div>
                `).join("")
            }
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
      <div class="text-[10px] font-bold tracking-[.18em] text-violet-500">COUPLE STUDY ARCADE</div>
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

      <div id="game-field-embed" class="space-y-3 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
        <div id="game-html-drop-zone" class="drop-zone text-xs text-violet-900 space-y-2">
          <p class="font-bold">Kéo thả file .html (trên PC) hoặc bấm chọn file bên dưới</p>
          <label class="inline-block cursor-pointer px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold shadow-xs">
            Chọn file .html từ thiết bị
            <input id="game-html-file-input" type="file" accept=".html,.htm,text/html" class="hidden" onchange="handlePickGameHtmlFile(event)" />
          </label>
          <p id="game-html-drop-status" class="text-[11px] text-violet-600">Tự động nhận tên game và nội dung mã HTML</p>
        </div>
        <div class="flex items-center justify-between gap-2">
          <label class="text-xs font-bold text-violet-800">MÃ NGUỒN TRÒ CHƠI</label>
          <span class="text-[10px] text-violet-500">HTML · CSS · JavaScript</span>
        </div>
        <textarea name="htmlCode" rows="10" spellcheck="false" autocomplete="off" placeholder="Chọn file .html ở trên hoặc dán mã HTML hoàn chỉnh vào đây..." class="game-code-editor w-full px-3.5 py-3 rounded-xl text-xs"></textarea>
      </div>

      <div class="flex justify-end gap-2 pt-2 border-t border-slate-100">
        <button type="button" onclick="closeModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold">Hủy</button>
        <button type="submit" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-sm font-bold shadow-sm">Lưu mini-game ✦</button>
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
        <div class="text-[10px] tracking-[.2em] font-bold text-violet-500">MINI QUIZ • ${escapeText(g.category || "Khác")}</div>
        <h3 class="font-extrabold text-xl mt-2 mb-4">${escapeText(g.title)}</h3>
        <p class="font-semibold text-base leading-relaxed mb-5">${escapeText(q.qText || "Câu hỏi")}</p>
        <div class="space-y-3">
          <button onclick="answerQuiz(${q.correct === 'A'})" class="w-full text-left px-4 py-3.5 rounded-xl border border-violet-100 bg-violet-50/60 hover:bg-violet-100 text-sm font-medium">A. ${escapeText(q.optA || "A")}</button>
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
