/* ==========================================================================
   js/dashboard.js — Page 1: Dashboard Overview
   ========================================================================== */

import { store } from "./data.js";
import { charts } from "./charts.js";
import { escapeHtml } from "./navigation.js";

let selectedRange = "24h";

export function initDashboard() {
  // Refresh button
  document.getElementById("dashRefreshBtn")?.addEventListener("click", () => {
    renderDashboard();
    store.emitToast("info", "Đã làm mới dữ liệu Dashboard.");
  });

  // Pump quick mode buttons
  document.querySelectorAll("#dashPumpSeg [data-pump-mode]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await store.setPumpControlMode(Number(btn.dataset.pumpMode));
      } catch (err) {
        store.emitToast("danger", "Lỗi ghi Firebase: " + err.message);
      }
    });
  });

  // Light quick mode buttons
  document.querySelectorAll("#dashLightSeg [data-light-mode]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await store.setLightControlMode(Number(btn.dataset.lightMode));
      } catch (err) {
        store.emitToast("danger", "Lỗi ghi Firebase: " + err.message);
      }
    });
  });

  // Chart time range filter: 1h, 6h, 24h, 7d
  document.querySelectorAll("#dashChartRangeSeg [data-range]").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedRange = btn.dataset.range;
      document.querySelectorAll("#dashChartRangeSeg .seg-btn").forEach(b => {
        b.classList.toggle("active", b === btn);
      });
      renderDashboardChart();
    });
  });
}

export function renderDashboard() {
  const devs = store.getAllDevices();
  const counts = { online: 0, warning: 0, offline: 0, error: 0 };
  devs.forEach(d => {
    if (counts[d.status] !== undefined) counts[d.status]++;
    else counts.online++;
  });

  const total = devs.length;
  const activeCount = counts.online + counts.warning;
  const onlinePct = total ? Math.round((activeCount / total) * 100) : 0;
  const offlinePct = total ? Math.round(((counts.offline + counts.error) / total) * 100) : 0;
  const warnEvents = store.events.filter(e => e.severity === "warning" || e.severity === "danger").length;

  // 4.1 KPI Cards
  setText("statTotalDevices", total);
  setText("statOnlineDevices", activeCount);
  setText("statOnlinePct", `${onlinePct}% active`);
  setText("statOfflineDevices", counts.offline + counts.error);
  setText("statOfflinePct", `${offlinePct}%`);
  setText("statTotalEvents", store.events.length);
  setText("statWarnCount", `${warnEvents} cảnh báo`);

  const srcBadge = document.getElementById("dashSourceBadge");
  if (srcBadge) {
    const mode = store.settings.dataMode;
    srcBadge.textContent = mode === "simulation" ? "SIMULATION MODE"
      : mode === "local_server" ? "LOCAL SQLITE SERVER"
      : "FIREBASE RTDB";
    srcBadge.className = `source-tag ${mode === "simulation" ? "sim" : "real"}`;
  }

  // Live Water Quality Card
  const t = store.telemetry;
  setText("dashTdsValue", t.sensorOk && t.tds !== null ? Math.round(t.tds) : "---");
  setText("dashTurbValue", t.sensorOk && t.turbidity !== null ? Math.round(t.turbidity) : "---");
  setText("dashTdsTh", Math.round(t.tdsTh));
  setText("dashTurbTh", Math.round(t.turbTh * 10) / 10);

  const wq = store.getWaterQualityScore();
  const wqBadge = document.getElementById("dashWaterQualityBadge");
  if (wqBadge) {
    wqBadge.textContent = wq.label;
    wqBadge.className = `badge badge-${wq.level === "neutral" ? "neutral" : wq.level}`;
  }
  setText("dashWaterScorePct", wq.score ? `${wq.score}%` : "--%");
  const wqBar = document.getElementById("dashWaterScoreBar");
  if (wqBar) {
    wqBar.style.width = `${wq.score}%`;
    wqBar.className = `progress-fill ${wq.level === "neutral" ? "" : wq.level}`.trim();
  }

  // Quick Actuators
  const pumpBadge = document.getElementById("dashPumpStateBadge");
  if (pumpBadge) {
    pumpBadge.textContent = t.pumpStatus ? "RUNNING" : "STOPPED";
    pumpBadge.className = `badge ${t.pumpStatus ? "badge-online" : "badge-neutral"}`;
  }
  document.querySelectorAll("#dashPumpSeg [data-pump-mode]").forEach(btn => {
    btn.classList.toggle("active", Number(btn.dataset.pumpMode) === t.controlMode);
  });

  const lightBadge = document.getElementById("dashLightStateBadge");
  if (lightBadge) {
    lightBadge.textContent = t.lightStatus ? "ON" : "OFF";
    lightBadge.className = `badge ${t.lightStatus ? "badge-online" : "badge-neutral"}`;
  }
  document.querySelectorAll("#dashLightSeg [data-light-mode]").forEach(btn => {
    btn.classList.toggle("active", Number(btn.dataset.lightMode) === t.lightMode);
  });

  // 4.2 Device Status Doughnut & Legend
  charts.updateDeviceDoughnut(counts);
  const legendEl = document.getElementById("deviceStatusLegend");
  if (legendEl) {
    const rows = [
      { label: "Online",  val: counts.online,  color: "#16A34A" },
      { label: "Warning", val: counts.warning, color: "#F59E0B" },
      { label: "Offline", val: counts.offline, color: "#64748B" },
      { label: "Error",   val: counts.error,   color: "#DC2626" }
    ];
    legendEl.innerHTML = rows.map(r => `
      <div class="kv-row" style="padding:5px 0">
        <span class="kv-key" style="display:flex;align-items:center;gap:7px">
          <span class="status-dot" style="background:${r.color}"></span>
          ${r.label}
        </span>
        <span class="kv-val mono">${r.val}</span>
      </div>
    `).join("");
  }

  // 4.3 Chart & 4.4 Recent Events
  renderDashboardChart();
  renderRecentEvents();
}

function renderDashboardChart() {
  const hist = store.historyEntries;
  let points = [];

  if (hist.length > 0) {
    const latestTs = hist[hist.length - 1].ts || Math.floor(Date.now() / 1000);
    const windowSec = selectedRange === "1h" ? 3600
      : selectedRange === "6h" ? 21600
      : selectedRange === "24h" ? 86400
      : 7 * 86400;

    points = hist.filter(p => !p.ts || (latestTs - p.ts) <= windowSec);
    if (!points.length) points = hist.slice(-60);
  } else if (store.streamBuffer.length > 0) {
    points = store.streamBuffer.map(s => ({
      ts: 0,
      t: s.time,
      tds: s.tds || 0,
      turb: s.turbidity || 0
    }));
  }

  // Downsample smoothly to max 120 points for crisp rendering
  let sampled = points;
  if (points.length > 120) {
    const step = Math.ceil(points.length / 120);
    sampled = points.filter((_, idx) => idx % step === 0 || idx === points.length - 1);
  }

  const labels = sampled.map(p => {
    if (p.ts && selectedRange === "7d") {
      const d = new Date(p.ts * 1000);
      return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    }
    if (p.t) return p.t;
    if (p.ts) return new Date(p.ts * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    return "--:--";
  });

  const tdsArr  = sampled.map(p => Math.round(p.tds || 0));
  const turbArr = sampled.map(p => Math.round(p.turb || 0));
  charts.updateDashMainLine(labels, tdsArr, turbArr);

  setText("dashChartFooterInfo", hist.length
    ? `Hiển thị ${sampled.length} mẫu trong khung ${selectedRange.toUpperCase()} (Tổng kho lưu trữ: ${hist.length} bản ghi)`
    : "Đang chờ bản ghi từ nhánh Firebase /History...");
}

function renderRecentEvents() {
  const container = document.getElementById("dashRecentEventsList");
  if (!container) return;

  const recent = store.events.slice(0, 8);
  if (!recent.length) {
    container.innerHTML = `<div class="state-box"><strong>Chưa có sự kiện</strong>Các hoạt động hệ thống sẽ hiển thị tại đây.</div>`;
    return;
  }

  container.innerHTML = recent.map(ev => {
    const badgeCls = ev.severity === "danger" ? "badge-danger"
      : ev.severity === "warning" ? "badge-warning"
      : "badge-neutral";
    return `
      <div style="padding:11px 16px;border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:4px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span style="font-size:12.5px;font-weight:600;color:var(--text-main)">${escapeHtml(ev.device)}</span>
          <span class="badge ${badgeCls}">${escapeHtml(ev.type)}</span>
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary)">${escapeHtml(ev.description)}</div>
        <div class="mono" style="font-size:11px;color:var(--text-muted)">${escapeHtml(ev.timeStr)}</div>
      </div>
    `;
  }).join("");
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

