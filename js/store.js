import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyApS_o4wRBj-bvYVSskcixa8e76VNTH2Rk",
  authDomain: "couplestudyapp.firebaseapp.com",
  projectId: "couplestudyapp",
  storageBucket: "couplestudyapp.firebasestorage.app",
  messagingSenderId: "830310577607",
  appId: "1:830310577607:web:3e9aae3246fc658d6515e2"
};

const app = initializeApp(firebaseConfig);
// Balanced offline cache: persist Firestore documents in IndexedDB when supported.
// Older browsers / private modes safely fall back to the default in-memory cache.
let firestore;
try {
  firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch (error) {
  console.warn("Firestore persistent cache unavailable; using memory cache.", error);
  firestore = getFirestore(app);
}
export const db = firestore;
export { collection, doc, setDoc, addDoc, updateDoc, deleteDoc };

export const GAME_CATEGORIES = ["Giải trí", "Học tập / Ôn bài", "2 người chơi", "Khác"];

export function createDefaultGrid(owner) {
  const days = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6"];
  const makeRows = (count) => Array.from({ length: count }, (_, idx) => ({
    id: `${owner}_r_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    time: "",
    cells: Object.fromEntries(days.map(d => [d, ""]))
  }));
  return {
    owner,
    days,
    topRows: makeRows(4),
    bottomRows: makeRows(3)
  };
}

export const state = {
  activeRole: "nam",
  activeSpace: "chung",
  selectedGameCategory: "Tất cả",
  headerMode: "full", // "full" | "compact" | "hidden"
auth: {
    namPin: "12052009",
    ngocPin: "12052009",
    namRecovery: "12052009",
    ngocRecovery: "12052009"
  },
  unlockedSession: {
    nam: false,
    ngoc: false
  },
  profile: {
    namName: "CaHeoo",
    ngocName: "Tiểu•๑miêu❥",
    namAvatar: "",
    ngocAvatar: "",
    namMood: "Đang học bài...",
    ngocMood: "Sẵn sàng chinh phục điểm cao!",
    lastPing: null
  },
  timeGrids: {
    nam: createDefaultGrid("nam"),
    ngoc: createDefaultGrid("ngoc")
  },
  schedules: [],
  assignments: [],
  mistakes: [],
  mindmaps: [],
  models3d: [],
  messages: [],
  games: []
};

let isInitialSnapshot = {
  schedules: true,
  assignments: true,
  mistakes: true,
  mindmaps: true,
  models3d: true,
  messages: true,
  games: true
};

let onStateChangeCallback = null;
let profileSnapshotInitialized = false;
export function setOnStateChange(fn) {
  onStateChangeCallback = fn;
}

export function triggerRender() {
  if (typeof onStateChangeCallback === "function") {
    onStateChangeCallback();
  }
}

export function escapeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

export function sanitizeUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return "https://" + s;
}

export function formatDateTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} • ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 750 * 1024) {
      reject(new Error("File vượt quá 750KB (giới hạn lưu trực tiếp trên Firestore miễn phí)."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function fileToText(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 750 * 1024) {
      reject(new Error("File vượt quá 750KB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsText(file, "UTF-8");
  });
}

export function bindDropZone(elId, onFile) {
  const zone = document.getElementById(elId);
  if (!zone) return;
  ["dragenter", "dragover"].forEach(ev => {
    zone.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.add("drag-over");
    });
  });
  ["dragleave", "drop"].forEach(ev => {
    zone.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.remove("drag-over");
    });
  });
  zone.addEventListener("drop", async (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      await onFile(file);
    } catch (err) {
      alert(err.message);
    }
  });
}

export function openModal(html) {
  const backdrop = document.getElementById("modal-backdrop");
  const box = document.getElementById("modal-box");
  box.innerHTML = html;
  backdrop.classList.remove("hidden");
  backdrop.classList.add("flex");
}

window.closeModal = () => {
  const backdrop = document.getElementById("modal-backdrop");
  backdrop.classList.add("hidden");
  backdrop.classList.remove("flex");
};

async function notifyUser(title, body, tag = "couple-study-hub") {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = {
    body: String(body || "Bạn có cập nhật mới trong Couple Study Hub."),
    icon: "./assets/app-icon-192.png",
    badge: "./assets/app-icon-192.png",
    tag,
    renotify: true,
    data: { url: "./index.html" }
  };
  try {
    const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.ready : null;
    if (registration?.showNotification) {
      await registration.showNotification(title, options);
    } else {
      new Notification(title, options);
    }
  } catch (error) {
    console.warn("Không thể hiển thị thông báo:", error);
  }
}

function isUserEditingGrid() {
  const el = document.activeElement;
  return Boolean(el && el.classList && el.classList.contains("ttb-cell-input"));
}

export function initRealtimeListeners() {
  const dot = document.getElementById("rt-status-dot");
  const txt = document.getElementById("rt-status-text");

  onSnapshot(doc(db, "couple_study", "profile"), (snap) => {
    const isFirstProfileSnapshot = !profileSnapshotInitialized;
    profileSnapshotInitialized = true;
    if (dot) dot.className = "inline-block w-2 h-2 rounded-full bg-emerald-500";
    if (txt) txt.textContent = "Realtime đã kết nối";
    if (snap.exists()) {
      const data = snap.data();
      const prevPing = state.profile.lastPing;
      state.profile = { ...state.profile, ...data };
      if (data.auth) {
        state.auth = { ...state.auth, ...data.auth };
      }
      triggerRender();
      if (!isFirstProfileSnapshot && state.profile.lastPing && state.profile.lastPing.at !== prevPing?.at && state.profile.lastPing.by !== state.activeRole) {
        notifyUser("Nhắc học từ người thương ♥", state.profile.lastPing.message || "Vào học cùng nhau nhé!");
      }
    }
  }, (err) => {
    if (dot) dot.className = "inline-block w-2 h-2 rounded-full bg-rose-500";
    if (txt) txt.textContent = "Lỗi kết nối Firestore: " + err.code;
  });

  ["nam", "ngoc"].forEach((owner) => {
    onSnapshot(doc(db, "couple_study", `timegrid_${owner}`), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const fallback = createDefaultGrid(owner);
        state.timeGrids[owner] = {
          owner,
          days: Array.isArray(data.days) && data.days.length ? data.days : fallback.days,
          topRows: Array.isArray(data.topRows) && data.topRows.length ? data.topRows : fallback.topRows,
          bottomRows: Array.isArray(data.bottomRows) ? data.bottomRows : fallback.bottomRows
        };
        if (state.activeSpace === owner && !isUserEditingGrid()) {
          triggerRender();
        }
      }
    });
  });

  const bindCol = (colName, stateKey, orderField = "createdAt") => {
    const q = query(collection(db, colName), orderBy(orderField, "desc"));
    onSnapshot(q, (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const isFirstSnapshot = isInitialSnapshot[stateKey] !== false;
      if (!isFirstSnapshot) {
        const added = snap.docChanges().filter(change => change.type === "added").map(change => ({ id: change.doc.id, ...change.doc.data() }));
        const incoming = added.find(item => {
          if (colName === "messages") return item.sender && item.sender !== state.activeRole;
          if (colName === "assignments") return item.owner === state.activeRole && (!item.assignedBy || item.assignedBy !== state.activeRole);
          if (["schedules", "mistakes", "mindmaps", "models3d"].includes(colName)) return item.owner && item.owner !== state.activeRole;
          if (colName === "games") return item.owner && item.owner !== state.activeRole;
          return false;
        });
        if (incoming) {
          let title = "Cập nhật mới trên Couple Study Hub";
          let body = "Có nội dung mới trong không gian học tập.";
          if (colName === "messages") {
            title = "Tin nhắn mới";
            const senderName = incoming.sender === "nam" ? state.profile.namName : state.profile.ngocName;
            body = `${senderName}: ${(incoming.text || (incoming.imageData ? "Đã gửi một ảnh" : "Đã gửi tệp đính kèm")).slice(0, 100)}`;
          } else if (colName === "assignments") {
            title = "Bạn vừa được giao nhiệm vụ";
            body = incoming.assignmentType === "mini-game"
              ? `🎮 ${incoming.gameTitle || incoming.title || "Nhiệm vụ mini-game"}`
              : `${incoming.subject || "Bài tập"}: ${incoming.title || "Nội dung mới"}`;
            window.dispatchEvent(new CustomEvent("csh:assignment-received", {
              detail: { title, body, id: incoming.id, owner: incoming.owner }
            }));
          } else if (colName === "games") {
            title = "Mini-game mới";
            body = incoming.title || "Một trò chơi mới đã được thêm vào kho.";
          } else {
            body = incoming.title || incoming.question || incoming.subject || `Có nội dung mới trong ${colName}.`;
          }
          notifyUser(title, body, `csh-${colName}-${incoming.id}`);
        }
      }
      isInitialSnapshot[stateKey] = false;
      state[stateKey] = list;
      if (!isUserEditingGrid()) triggerRender();
    }, (error) => {
      console.warn(`Không thể đồng bộ ${colName}:`, error);
    });
  };

  bindCol("schedules", "schedules");
  bindCol("assignments", "assignments");
  bindCol("mistakes", "mistakes");
  bindCol("mindmaps", "mindmaps");
  bindCol("models3d", "models3d");
  bindCol("messages", "messages");
  bindCol("games", "games");
}
