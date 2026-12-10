import { db, doc, setDoc, state, createDefaultGrid, escapeText, triggerRender } from "./store.js";

async function saveTimeGrid(owner) {
  const grid = state.timeGrids[owner];
  if (!grid) return;
  await setDoc(doc(db, "couple_study", `timegrid_${owner}`), {
    owner,
    days: grid.days,
    topRows: grid.topRows,
    bottomRows: grid.bottomRows,
    updatedAt: Date.now()
  }, { merge: true });
}

function renderTimeGridTable(owner, sectionKey, rows) {
  const grid = state.timeGrids[owner];
  const days = grid.days;
  return `
    <div class="overflow-x-auto custom-scroll">
      <table class="ttb-table">
        <thead>
          <tr>
            <th style="width: 135px;">Thời gian</th>
            ${days.map(day => `<th>${escapeText(day)}</th>`).join("")}
            <th style="width: 44px;"></th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(row => `
            <tr>
              <td>
                <input
                  type="text"
                  value="${escapeText(row.time || "")}"
                  placeholder="VD: 07:00 - 09:00"
                  oninput="updateGridTime('${owner}', '${sectionKey}', '${row.id}', this.value)"
                  onblur="commitGridSave('${owner}')"
                  onkeydown="if(event.key==='Enter'){this.blur();}"
                  class="ttb-cell-input ttb-time-input"
                />
              </td>
              ${days.map(day => `
                <td>
                  <textarea
                    rows="2"
                    placeholder="Việc cần làm..."
                    oninput="updateGridCell('${owner}', '${sectionKey}', '${row.id}', '${day.replace(/'/g, "\\'")}', this.value)"
                    onblur="commitGridSave('${owner}')"
                    class="ttb-cell-input"
                  >${escapeText((row.cells && row.cells[day]) || "")}</textarea>
                </td>
              `).join("")}
              <td class="text-center align-middle">
                <button
                  type="button"
                  title="Xóa hàng"
                  onclick="removeGridRow('${owner}', '${sectionKey}', '${row.id}')"
                  class="text-rose-500 hover:text-rose-700 font-bold text-sm px-1.5 py-1"
                >×</button>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

export function renderTimeGridSection(owner, accent) {
  const grid = state.timeGrids[owner] || createDefaultGrid(owner);
  return `
    <div class="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 class="font-bold text-base sm:text-lg">Bảng thời gian biểu cá nhân</h3>
          <p class="text-xs text-slate-500">Bấm trực tiếp vào từng ô để nhập thời gian và việc cần làm theo từng thứ. Tự lưu khi rời ô.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="addGridDay('${owner}')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold">+ Thêm thứ</button>
          <button type="button" onclick="addGridRow('${owner}', 'topRows')" class="px-3 py-1.5 rounded-lg bg-${accent}-600 text-white text-xs font-semibold hover:opacity-90">+ Thêm hàng trên</button>
          <button type="button" onclick="addGridRow('${owner}', 'bottomRows')" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:opacity-90">+ Thêm hàng dưới</button>
        </div>
      </div>

      <div class="space-y-4">
        ${renderTimeGridTable(owner, "topRows", grid.topRows || [])}
        ${renderTimeGridTable(owner, "bottomRows", grid.bottomRows || [])}
      </div>
    </div>
  `;
}

window.updateGridTime = (owner, sectionKey, rowId, value) => {
  const rows = state.timeGrids[owner]?.[sectionKey];
  const row = rows?.find(r => r.id === rowId);
  if (row) row.time = value;
};

window.updateGridCell = (owner, sectionKey, rowId, day, value) => {
  const rows = state.timeGrids[owner]?.[sectionKey];
  const row = rows?.find(r => r.id === rowId);
  if (row) {
    if (!row.cells) row.cells = {};
    row.cells[day] = value;
  }
};

window.commitGridSave = async (owner) => {
  try {
    await saveTimeGrid(owner);
  } catch (err) {
    console.error(err);
  }
};

window.addGridRow = async (owner, sectionKey) => {
  const grid = state.timeGrids[owner] || createDefaultGrid(owner);
  const days = grid.days || ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6"];
  grid[sectionKey] = grid[sectionKey] || [];
  grid[sectionKey].push({
    id: `${owner}_r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    time: "",
    cells: Object.fromEntries(days.map(d => [d, ""]))
  });
  triggerRender();
  await saveTimeGrid(owner);
};

window.removeGridRow = async (owner, sectionKey, rowId) => {
  const grid = state.timeGrids[owner];
  if (!grid || !Array.isArray(grid[sectionKey])) return;
  grid[sectionKey] = grid[sectionKey].filter(r => r.id !== rowId);
  triggerRender();
  await saveTimeGrid(owner);
};

window.addGridDay = async (owner) => {
  const grid = state.timeGrids[owner] || createDefaultGrid(owner);
  const nextDay = prompt("Nhập tên cột thứ/ngày muốn thêm (VD: Thứ 7 hoặc Chủ nhật):");
  const clean = (nextDay || "").trim();
  if (!clean) return;
  if (!grid.days.includes(clean)) {
    grid.days.push(clean);
    ["topRows", "bottomRows"].forEach(sec => {
      (grid[sec] || []).forEach(r => {
        r.cells = r.cells || {};
        r.cells[clean] = "";
      });
    });
    triggerRender();
    await saveTimeGrid(owner);
  }
};
