/* ==========================================================================
   js/events.js — Page 6: Event History (Search, Filter, Pagination, Detail)
   ========================================================================== */

import { store } from "./data.js";
import { escapeHtml } from "./navigation.js";

const PAGE_SIZE = 10;
let currentPage = 1;
let query = "";
let typeFilter = "all";
let timeFilter = "all";

export function initEvents() {
  document.getElementById("eventSearchInput")?.addEventListener("input", (e) => {
    query = e.target.value.trim().toLowerCase();
    currentPage = 1;
    renderEvents();
  });

  document.getElementById("eventTypeFilter")?.addEventListener("change", (e) => {
    typeFilter = e.target.value;
    currentPage = 1;
    renderEvents();
  });

  document.getElementById("eventTimeFilter")?.addEventListener("change", (e) => {
    timeFilter = e.target.value;
    currentPage = 1;
    renderEvents();
  });

  document.getElementById("eventPrevPageBtn")?.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage--;
      renderEvents();
    }
  });

  document.getElementById("eventNextPageBtn")?.addEventListener("click", () => {
    currentPage++;
    renderEvents();
  });

  document.getElementById("clearEventsBtn")?.addEventListener("click", () => {
    if (window.confirm("Xóa toàn bộ nhật ký sự kiện đã lưu?")) {
      store.clearAllEvents();
    }
  });

  document.getElementById("exportEventsCsvBtn")?.addEventListener("click", exportEventsCSV);

  const modal = document.getElementById("eventDetailModalOverlay");
  const close = () => modal?.classList.remove("open");
  document.getElementById("closeEventModalBtn")?.addEventListener("click", close);
  document.getElementById("okEventModalBtn")?.addEventListener("click", close);
}

function getFilteredEvents() {
  const now = Date.now();
  const maxAgeMs = timeFilter === "1h" ? 3600e3
    : timeFilter === "24h" ? 86400e3
    : timeFilter === "7d" ? 7 * 86400e3
    : Infinity;

  return store.events.filter(ev => {
    if (typeFilter !== "all" && ev.type !== typeFilter) return false;
    if (maxAgeMs !== Infinity && (now - (ev.timestamp || now)) > maxAgeMs) return false;
    if (query) {
      const hay = `${ev.id} ${ev.device} ${ev.type} ${ev.description}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function renderEvents() {
  const filtered = getFilteredEvents();
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  const sumEl = document.getElementById("eventPaginationSummary");
  const indEl = document.getElementById("eventPageIndicator");
  const prevB = document.getElementById("eventPrevPageBtn");
  const nextB = document.getElementById("eventNextPageBtn");

  if (sumEl) sumEl.textContent = `${filtered.length} sự kiện phù hợp`;
  if (indEl) indEl.textContent = `Trang ${currentPage} / ${totalPages}`;
  if (prevB) prevB.disabled = currentPage <= 1;
  if (nextB) nextB.disabled = currentPage >= totalPages;

  const tbody = document.getElementById("eventTableBody");
  if (!tbody) return;

  if (!pageItems.length) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="state-box"><strong>Không có sự kiện nào</strong>Chưa có nhật ký khớp với bộ lọc hiện tại.</div></td></tr>`;
    return;
  }

  tbody.innerHTML = pageItems.map(ev => {
    const sevCls = ev.severity === "danger" ? "badge-danger"
      : ev.severity === "warning" ? "badge-warning"
      : "badge-online";
    return `
      <tr>
        <td class="mono" style="font-size:12px">${escapeHtml(ev.id)}</td>
        <td style="font-weight:500">${escapeHtml(ev.device)}</td>
        <td>${escapeHtml(ev.type)}</td>
        <td style="max-width:360px">${escapeHtml(ev.description)}</td>
        <td class="mono" style="font-size:12px;color:var(--text-secondary)">${escapeHtml(ev.timeStr)}</td>
        <td><span class="badge ${sevCls}">${escapeHtml(ev.severity.toUpperCase())}</span></td>
        <td style="text-align:right">
          <button type="button" class="btn btn-sm" data-ev-id="${escapeHtml(ev.id)}">Xem</button>
        </td>
      </tr>
    `;
  }).join("");

  tbody.querySelectorAll("button[data-ev-id]").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = store.events.find(x => x.id === btn.dataset.evId);
      if (target) openEventDetailModal(target);
    });
  });
}

function openEventDetailModal(ev) {
  const modal = document.getElementById("eventDetailModalOverlay");
  const body  = document.getElementById("eventDetailModalBody");
  if (!modal || !body) return;

  body.innerHTML = `
    <div class="kv-list">
      <div class="kv-row"><span class="kv-key">Event ID</span><span class="kv-val mono">${escapeHtml(ev.id)}</span></div>
      <div class="kv-row"><span class="kv-key">Thiết bị nguồn</span><span class="kv-val">${escapeHtml(ev.device)}</span></div>
      <div class="kv-row"><span class="kv-key">Phân loại</span><span class="kv-val">${escapeHtml(ev.type)}</span></div>
      <div class="kv-row"><span class="kv-key">Mức độ (Severity)</span><span class="kv-val">${escapeHtml(ev.severity.toUpperCase())}</span></div>
      <div class="kv-row"><span class="kv-key">Thời điểm ghi nhận</span><span class="kv-val mono">${escapeHtml(ev.timeStr)}</span></div>
    </div>
    <div style="padding:12px;background:#F8FAFC;border:1px solid var(--border);border-radius:var(--radius-md);font-size:13px">
      <strong>Mô tả chi tiết:</strong>
      <p style="margin-top:4px;color:var(--text-secondary)">${escapeHtml(ev.description)}</p>
    </div>
  `;
  modal.classList.add("open");
}

function exportEventsCSV() {
  if (!store.events.length) {
    store.emitToast("warning", "Nhật ký sự kiện đang trống.");
    return;
  }
  let csv = "\uFEFFEvent ID,Device,Event Type,Description,Timestamp,Severity\n";
  store.events.forEach(e => {
    csv += `"${e.id}","${e.device}","${e.type}","${String(e.description).replace(/"/g, '""')}","${e.timeStr}","${e.severity}"\n`;
  });
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `BECA_Events_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  store.emitToast("success", "Đã xuất danh sách sự kiện ra CSV.");
}

