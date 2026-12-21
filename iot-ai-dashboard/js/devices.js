/* ==========================================================================
   js/devices.js — Page 2: Device Management (CRUD, Sort, Filter, Detail, OTA)
   ========================================================================== */

import { store } from "./data.js";
import { escapeHtml } from "./navigation.js";

let searchQuery = "";
let statusFilter = "all";
let sortField = "id";
let sortAsc = true;
let selectedDeviceId = "ESP32-AQ-01";

export function initDevices() {
  document.getElementById("deviceSearchInput")?.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim().toLowerCase();
    renderDevices();
  });

  document.getElementById("deviceStatusFilter")?.addEventListener("change", (e) => {
    statusFilter = e.target.value;
    renderDevices();
  });

  // Sortable table headers
  document.querySelectorAll("#page-devices th.sortable").forEach(th => {
    th.addEventListener("click", () => {
      const f = th.dataset.sort;
      if (sortField === f) sortAsc = !sortAsc;
      else { sortField = f; sortAsc = true; }
      renderDevices();
    });
  });

  // Modal triggers
  const modal = document.getElementById("deviceModalOverlay");
  const closeModal = () => modal?.classList.remove("open");

  document.getElementById("openAddDeviceModalBtn")?.addEventListener("click", () => {
    openDeviceModal(null);
  });
  document.getElementById("closeDeviceModalBtn")?.addEventListener("click", closeModal);
  document.getElementById("cancelDeviceModalBtn")?.addEventListener("click", closeModal);

  document.getElementById("deviceForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const mode = document.getElementById("devFormEditMode").value;
    const payload = {
      id:     document.getElementById("devFormId").value,
      name:   document.getElementById("devFormName").value,
      type:   document.getElementById("devFormType").value,
      ip:     document.getElementById("devFormIp").value,
      status: document.getElementById("devFormStatus").value,
      notes:  document.getElementById("devFormNotes").value
    };

    try {
      if (mode === "edit") {
        store.updateDevice(payload.id, payload);
        store.emitToast("success", `Đã cập nhật thiết bị ${payload.id}.`);
      } else {
        const created = store.addDevice(payload);
        selectedDeviceId = created.id;
        store.emitToast("success", `Đã thêm thiết bị ${created.id}.`);
      }
      closeModal();
      renderDevices();
    } catch (err) {
      store.emitToast("danger", err.message);
    }
  });

  // Quick preset URL fill inside Device Management OTA card
  document.getElementById("otaQuickFillDevBtn")?.addEventListener("click", () => {
    const urlEl = document.getElementById("otaUrlInput");
    if (urlEl) urlEl.value = "https://raw.githubusercontent.com/hoangngo2464-lgtm/IOT--Smart-Aquarium-IoT-System/main/beca_4.0.3.ino.bin";
    store.emitToast("info", "Đã điền mẫu đường dẫn .bin từ GitHub.");
  });

  // OTA Firmware Update button
  document.getElementById("triggerOtaBtn")?.addEventListener("click", async () => {
    const version = document.getElementById("otaVersionInput")?.value.trim();
    const url     = document.getElementById("otaUrlInput")?.value.trim();
    const note    = document.getElementById("otaNoteInput")?.value.trim();
    try {
      await store.triggerOta({ version, url, note });
    } catch (err) {
      store.emitToast("danger", err.message);
    }
  });
}

function openDeviceModal(device) {
  const modal = document.getElementById("deviceModalOverlay");
  const title = document.getElementById("deviceModalTitle");
  const idInp = document.getElementById("devFormId");

  if (device) {
    document.getElementById("devFormEditMode").value = "edit";
    title.textContent = `Chỉnh sửa thiết bị: ${device.id}`;
    idInp.value = device.id;
    idInp.disabled = true;
    document.getElementById("devFormName").value   = device.name;
    document.getElementById("devFormType").value   = device.type;
    document.getElementById("devFormIp").value     = device.ip;
    document.getElementById("devFormStatus").value = device.status;
    document.getElementById("devFormNotes").value  = device.notes || "";
  } else {
    document.getElementById("devFormEditMode").value = "add";
    title.textContent = "Thêm thiết bị IoT mới";
    idInp.value = "";
    idInp.disabled = false;
    document.getElementById("devFormName").value   = "";
    document.getElementById("devFormType").value   = "Sensor";
    document.getElementById("devFormIp").value     = "";
    document.getElementById("devFormStatus").value = "online";
    document.getElementById("devFormNotes").value  = "";
  }
  modal?.classList.add("open");
}

export function renderDevices() {
  const all = store.getAllDevices();
  let filtered = all.filter(d => {
    if (statusFilter !== "all" && d.status !== statusFilter) return false;
    if (searchQuery) {
      const hay = `${d.id} ${d.name} ${d.type} ${d.ip}`.toLowerCase();
      if (!hay.includes(searchQuery)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    const va = String(a[sortField] ?? "").toLowerCase();
    const vb = String(b[sortField] ?? "").toLowerCase();
    return sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
  });

  const summary = document.getElementById("deviceCountSummary");
  if (summary) summary.textContent = `Hiển thị ${filtered.length} / ${all.length} thiết bị`;

  const tbody = document.getElementById("deviceTableBody");
  if (!tbody) return;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="state-box"><strong>Không tìm thấy thiết bị</strong>Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái.</div></td></tr>`;
  } else {
    tbody.innerHTML = filtered.map(d => {
      const stCls = d.status === "online" ? "badge-online"
        : d.status === "warning" ? "badge-warning"
        : "badge-danger";
      const srcTag = d.source === "LIVE"
        ? `<span class="source-tag real">LIVE</span>`
        : `<span class="source-tag sim">${escapeHtml(d.source)}</span>`;
      const isSelected = d.id === selectedDeviceId;

      return `
        <tr class="${isSelected ? "selected" : ""}" data-dev-row="${escapeHtml(d.id)}" style="cursor:pointer">
          <td class="mono" style="font-weight:600">${escapeHtml(d.id)}</td>
          <td style="font-weight:500">${escapeHtml(d.name)}</td>
          <td>${escapeHtml(d.type)}</td>
          <td class="mono" style="font-size:12px;color:var(--text-secondary)">${escapeHtml(d.ip)}</td>
          <td><span class="badge ${stCls}"><span class="status-dot"></span>${escapeHtml(d.status.toUpperCase())}</span></td>
          <td>${srcTag}</td>
          <td class="mono" style="font-size:12px;color:var(--text-secondary)">${escapeHtml(d.lastActive || "--")}</td>
          <td style="text-align:right;white-space:nowrap">
            <button type="button" class="btn btn-sm" data-action="inspect" data-id="${escapeHtml(d.id)}">Chi tiết</button>
            ${!d.core ? `
              <button type="button" class="btn btn-sm" data-action="edit" data-id="${escapeHtml(d.id)}">Sửa</button>
              <button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="${escapeHtml(d.id)}">Xóa</button>
            ` : ""}
          </td>
        </tr>
      `;
    }).join("");

    // Bind row & action clicks
    tbody.querySelectorAll("tr[data-dev-row]").forEach(row => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        selectedDeviceId = row.dataset.devRow;
        renderDevices();
      });
    });

    tbody.querySelectorAll("button[data-action]").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.dataset.id;
        const act = btn.dataset.action;
        const dev = all.find(x => x.id === id);
        if (!dev) return;

        if (act === "inspect") {
          selectedDeviceId = id;
          renderDevices();
        } else if (act === "edit") {
          openDeviceModal(dev);
        } else if (act === "delete") {
          if (window.confirm(`Xác nhận xóa thiết bị "${dev.name}" (${dev.id})?`)) {
            store.deleteDevice(id);
            if (selectedDeviceId === id) selectedDeviceId = "ESP32-AQ-01";
            renderDevices();
          }
        }
      });
    });
  }

  renderDeviceDetail(all);
  renderOtaStatus();
}

function renderDeviceDetail(allDevices) {
  const dev = allDevices.find(d => d.id === selectedDeviceId) || allDevices[0];
  const titleEl = document.getElementById("detailDeviceTitle");
  const subEl   = document.getElementById("detailDeviceSub");
  const badgeEl = document.getElementById("detailDeviceBadge");
  const bodyEl  = document.getElementById("detailDeviceBody");
  if (!bodyEl || !dev) return;

  titleEl.textContent = `${dev.name} (${dev.id})`;
  subEl.textContent   = `${dev.type} · ${dev.ip}`;
  badgeEl.textContent = dev.status.toUpperCase();
  badgeEl.className   = `badge ${dev.status === "online" ? "badge-online" : dev.status === "warning" ? "badge-warning" : "badge-danger"}`;

  const t = store.telemetry;
  let liveReadingHtml = "";

  if (dev.id === "SNS-TDS-34") {
    liveReadingHtml = `<div class="kv-row"><span class="kv-key">Giá trị đo hiện tại</span><span class="kv-val mono">${t.tds !== null ? Math.round(t.tds) + " ppm" : "---"} (Ngưỡng: ${t.tdsTh} ppm)</span></div>`;
  } else if (dev.id === "SNS-TRB-35") {
    liveReadingHtml = `<div class="kv-row"><span class="kv-key">Giá trị đo hiện tại</span><span class="kv-val mono">${t.turbidity !== null ? Math.round(t.turbidity) + " %" : "---"} (Ngưỡng: ${t.turbTh}%)</span></div>`;
  } else if (dev.id === "ACT-PMP-25") {
    liveReadingHtml = `
      <div class="kv-row"><span class="kv-key">Trạng thái Relay</span><span class="kv-val mono">${t.pumpStatus ? "ON (HIGH)" : "OFF (LOW)"}</span></div>
      <div style="margin-top:12px">
        <div class="form-label" style="margin-bottom:6px">Điều khiển thiết bị trực tiếp</div>
        <div class="segmented">
          <button type="button" class="seg-btn ${t.controlMode === 0 ? "active" : ""}" data-det-pump="0">Auto</button>
          <button type="button" class="seg-btn ${t.controlMode === 1 ? "active" : ""}" data-det-pump="1">Bật (ON)</button>
          <button type="button" class="seg-btn ${t.controlMode === 2 ? "active" : ""}" data-det-pump="2">Tắt (OFF)</button>
        </div>
      </div>`;
  } else if (dev.id === "ACT-LED-26") {
    liveReadingHtml = `
      <div class="kv-row"><span class="kv-key">Trạng thái Relay</span><span class="kv-val mono">${t.lightStatus ? "ON (HIGH)" : "OFF (LOW)"} · Lịch ${t.onHour}h–${t.offHour}h</span></div>
      <div style="margin-top:12px">
        <div class="form-label" style="margin-bottom:6px">Điều khiển thiết bị trực tiếp</div>
        <div class="segmented">
          <button type="button" class="seg-btn ${t.lightMode === 0 ? "active" : ""}" data-det-light="0">Theo lịch</button>
          <button type="button" class="seg-btn ${t.lightMode === 1 ? "active" : ""}" data-det-light="1">Bật (ON)</button>
          <button type="button" class="seg-btn ${t.lightMode === 2 ? "active" : ""}" data-det-light="2">Tắt (OFF)</button>
        </div>
      </div>`;
  } else if (dev.id === "AUX-ENV-S1") {
    liveReadingHtml = `<div class="kv-row"><span class="kv-key">Kênh mô phỏng</span><span class="kv-val mono">${t.simTemp}°C · ${t.simHumidity}% · ${t.simVoltage}V · ${t.simCurrent}A</span></div>`;
  } else {
    liveReadingHtml = `<div class="kv-row"><span class="kv-key">Firmware hiện tại</span><span class="kv-val mono">v${escapeHtml(t.otaVersion)} (${t.otaUpdateCount} lần OTA)</span></div>`;
  }

  const devEvents = store.events.filter(ev => ev.device === dev.id).slice(0, 4);

  bodyEl.innerHTML = `
    <div class="kv-list">
      <div class="kv-row"><span class="kv-key">Device ID</span><span class="kv-val mono">${escapeHtml(dev.id)}</span></div>
      <div class="kv-row"><span class="kv-key">Nguồn dữ liệu</span><span class="kv-val">${escapeHtml(dev.source)}</span></div>
      <div class="kv-row"><span class="kv-key">Hoạt động gần nhất</span><span class="kv-val mono">${escapeHtml(dev.lastActive || "--")}</span></div>
      <div class="kv-row"><span class="kv-key">Mô tả kỹ thuật</span><span class="kv-val">${escapeHtml(dev.notes || "Không có ghi chú")}</span></div>
      ${liveReadingHtml}
    </div>
    <div class="mt-16">
      <div class="form-label" style="margin-bottom:6px">Sự kiện gần đây của thiết bị</div>
      ${devEvents.length ? devEvents.map(e => `
        <div style="font-size:12px;padding:7px 0;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:8px">
          <span style="color:var(--text-secondary)">${escapeHtml(e.description)}</span>
          <span class="mono" style="color:var(--text-muted);white-space:nowrap">${escapeHtml(e.timeStr.split(" ")[0])}</span>
        </div>
      `).join("") : `<div style="font-size:12px;color:var(--text-muted)">Chưa phát sinh sự kiện riêng cho node này.</div>`}
    </div>
  `;

  bodyEl.querySelectorAll("[data-det-pump]").forEach(b => {
    b.addEventListener("click", () => store.setPumpControlMode(Number(b.dataset.detPump)));
  });
  bodyEl.querySelectorAll("[data-det-light]").forEach(b => {
    b.addEventListener("click", () => store.setLightControlMode(Number(b.dataset.detLight)));
  });
}

function renderOtaStatus() {
  const t = store.telemetry;
  const verBadge = document.getElementById("otaCurrentVerBadge");
  const stLabel  = document.getElementById("otaStatusLabel");
  const pctEl    = document.getElementById("otaProgressPct");
  const barEl    = document.getElementById("otaProgressBar");

  if (verBadge) verBadge.textContent = `v${String(t.otaVersion).replace(/^v/i, "")}`;
  if (pctEl)    pctEl.textContent = `${t.otaProgress}%`;
  if (barEl) {
    barEl.style.width = `${Math.max(0, Math.min(100, t.otaProgress))}%`;
    barEl.className = (t.otaStatus === 1 || t.otaStatus === 2) ? "progress-fill ota-animated"
      : t.otaStatus === 3 ? "progress-fill success"
      : t.otaStatus === -1 ? "progress-fill danger"
      : "progress-fill";
  }

  if (stLabel) {
    const statusMap = {
      0: "Sẵn sàng cập nhật",
      1: "Đã gửi lệnh OTA xuống ESP32...",
      2: "ESP32 đang tải & ghi Firmware vào Flash...",
      3: "Cập nhật OTA thành công!",
      [-1]: "Lỗi cập nhật OTA — Kiểm tra phân vùng OTA hoặc đường dẫn .bin"
    };
    stLabel.textContent = statusMap[t.otaStatus] || "Sẵn sàng cập nhật";
  }
}

