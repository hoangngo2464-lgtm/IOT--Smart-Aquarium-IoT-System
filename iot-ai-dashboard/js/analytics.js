/* ==========================================================================
   js/analytics.js — Page 5: Data Analytics, Day History Slider & CSV Export
   ========================================================================== */

import { store } from "./data.js";
import { charts } from "./charts.js";

let viewMode = "day"; // 'day' | 'recent200' | 'all'
let selectedDayKey = null;
let availableDays = [];
let channelFilter = "all";

function toDayKey(tsSec) {
  if (!tsSec) return "unknown";
  const d = new Date(tsSec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDayDisplay(dayKey, short = false) {
  if (!dayKey || dayKey === "unknown") return "Không rõ ngày";
  const [y, m, d] = dayKey.split("-");
  if (short) return `${d}/${m}`;

  const now = new Date();
  const todayKey = toDayKey(Math.floor(now.getTime() / 1000));
  const yestKey  = toDayKey(Math.floor((now.getTime() - 86400000) / 1000));
  const full = `${d}/${m}/${y}`;
  if (dayKey === todayKey) return `${full} (Hôm nay)`;
  if (dayKey === yestKey)  return `${full} (Hôm qua)`;
  return full;
}

export function initAnalytics() {
  // Channel filter
  document.getElementById("analyticsDeviceFilter")?.addEventListener("change", (e) => {
    channelFilter = e.target.value;
    renderAnalytics();
  });

  // View mode segmented buttons
  document.querySelectorAll("#analyticsQuickModeSeg [data-ana-mode]").forEach(btn => {
    btn.addEventListener("click", () => {
      viewMode = btn.dataset.anaMode;
      document.querySelectorAll("#analyticsQuickModeSeg .seg-btn").forEach(b => {
        b.classList.toggle("active", b === btn);
      });
      renderAnalytics();
    });
  });

  // Interactive Day Range Slider
  const slider = document.getElementById("anaDayRangeSlider");
  slider?.addEventListener("input", (e) => {
    const idx = parseInt(e.target.value, 10);
    if (!Number.isNaN(idx) && availableDays[idx]) {
      viewMode = "day";
      syncModeSegmentUI();
      selectedDayKey = availableDays[idx];
      renderAnalytics();
    }
  });

  document.getElementById("anaPrevDayBtn")?.addEventListener("click", () => stepDay(-1));
  document.getElementById("anaNextDayBtn")?.addEventListener("click", () => stepDay(1));
  document.getElementById("anaLatestDayBtn")?.addEventListener("click", () => {
    if (!availableDays.length) return;
    viewMode = "day";
    syncModeSegmentUI();
    selectedDayKey = availableDays[availableDays.length - 1];
    renderAnalytics();
  });

  // CSV Export button
  document.getElementById("exportAnalyticsCsvBtn")?.addEventListener("click", exportAnalyticsCSV);
}

function syncModeSegmentUI() {
  document.querySelectorAll("#analyticsQuickModeSeg [data-ana-mode]").forEach(b => {
    b.classList.toggle("active", b.dataset.anaMode === viewMode);
  });
}

function stepDay(delta) {
  if (!availableDays.length) return;
  viewMode = "day";
  syncModeSegmentUI();
  const curIdx = availableDays.indexOf(selectedDayKey);
  const baseIdx = curIdx === -1 ? availableDays.length - 1 : curIdx;
  const nextIdx = Math.max(0, Math.min(availableDays.length - 1, baseIdx + delta));
  selectedDayKey = availableDays[nextIdx];
  renderAnalytics();
}

export function renderAnalytics() {
  const entries = store.historyEntries;

  // Build sorted list of unique calendar days
  const set = new Set();
  entries.forEach(e => set.add(toDayKey(e.ts)));
  availableDays = [...set].filter(k => k !== "unknown").sort();
  if (!availableDays.length && set.has("unknown")) availableDays.push("unknown");

  if (!selectedDayKey || !availableDays.includes(selectedDayKey)) {
    selectedDayKey = availableDays.length ? availableDays[availableDays.length - 1] : null;
  }

  // Sync slider UI
  const slider  = document.getElementById("anaDayRangeSlider");
  const minLbl  = document.getElementById("anaMinDateLabel");
  const maxLbl  = document.getElementById("anaMaxDateLabel");
  const prevBtn = document.getElementById("anaPrevDayBtn");
  const nextBtn = document.getElementById("anaNextDayBtn");
  const dayBadge= document.getElementById("anaSelectedDayBadge");
  const dayStats= document.getElementById("anaSelectedDayStats");

  const dayIdx = availableDays.indexOf(selectedDayKey);

  if (slider) {
    slider.min = 0;
    slider.max = Math.max(0, availableDays.length - 1);
    slider.value = Math.max(0, dayIdx);
    slider.disabled = availableDays.length <= 1;
  }
  if (minLbl) minLbl.textContent = availableDays.length ? formatDayDisplay(availableDays[0], true) : "--/--";
  if (maxLbl) maxLbl.textContent = availableDays.length ? formatDayDisplay(availableDays[availableDays.length - 1], true) : "--/--";
  if (prevBtn) prevBtn.disabled = viewMode !== "day" || dayIdx <= 0;
  if (nextBtn) nextBtn.disabled = viewMode !== "day" || dayIdx < 0 || dayIdx >= availableDays.length - 1;

  // Filter dataset according to mode & selected day
  let subset = [];
  if (viewMode === "recent200") {
    subset = entries.slice(-200);
  } else if (viewMode === "all") {
    subset = entries;
  } else if (selectedDayKey) {
    subset = entries.filter(e => toDayKey(e.ts) === selectedDayKey);
  }

  if (dayBadge) {
    if (!availableDays.length) dayBadge.textContent = "Chưa có dữ liệu /History";
    else if (viewMode === "recent200") dayBadge.textContent = "200 điểm đo gần nhất";
    else if (viewMode === "all") dayBadge.textContent = `Toàn bộ (${availableDays.length} ngày)`;
    else dayBadge.textContent = `Ngày: ${formatDayDisplay(selectedDayKey)}`;
  }

  // Compute averages & actuator duty cycle on subset
  let avgTds = "--", avgTurb = "--", pumpDuty = 0, lightDuty = 0;
  if (subset.length > 0) {
    avgTds = Math.round(subset.reduce((s, x) => s + (x.tds || 0), 0) / subset.length);
    avgTurb = Math.round(subset.reduce((s, x) => s + (x.turb || 0), 0) / subset.length);
    pumpDuty = Math.round((subset.filter(x => x.pump).length / subset.length) * 100);
    lightDuty = Math.round((subset.filter(x => x.light).length / subset.length) * 100);
  }

  if (dayStats) {
    dayStats.textContent = subset.length
      ? `${subset.length} mẫu đo · TB TDS: ${avgTds} ppm · TB Đục: ${avgTurb}%`
      : "0 mẫu đo";
  }

  // Downsample if > 240 points so chart stays responsive
  let plotted = subset;
  if (subset.length > 240) {
    const step = Math.ceil(subset.length / 240);
    plotted = subset.filter((_, i) => i % step === 0 || i === subset.length - 1);
  }

  const labels = plotted.map(e => {
    const tStr = e.t || (e.ts ? new Date(e.ts * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "--:--");
    if (viewMode !== "day" && e.ts) {
      return `${formatDayDisplay(toDayKey(e.ts), true)} ${tStr}`;
    }
    return tStr;
  });

  charts.updateAnalyticsHistory(
    labels,
    plotted.map(e => Math.round(e.tds || 0)),
    plotted.map(e => Math.round(e.turb || 0)),
    channelFilter
  );

  const totalEl = document.getElementById("analyticsTotalSummary");
  const avgEl   = document.getElementById("analyticsAvgSummary");
  if (totalEl) totalEl.textContent = `Kho lưu trữ Firebase /History: ${entries.length} bản ghi trên ${availableDays.length} ngày`;
  if (avgEl)   avgEl.textContent   = `TB TDS: ${avgTds} ppm | TB Độ đục: ${avgTurb}%`;

  // Secondary chart: Event Distribution
  const evTypes = [
    "Device Connected",
    "Device Disconnected",
    "Threshold Warning",
    "Control Action",
    "AI Detection",
    "System Error"
  ];
  const evCounts = evTypes.map(t => store.events.filter(e => e.type === t).length);
  charts.updateAnalyticsEvents(evCounts);

  // Actuator Duty Cycle Summary Card
  const actBody = document.getElementById("analyticsActuatorStatsBody");
  if (actBody) {
    actBody.innerHTML = `
      <div class="stack-md">
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px">
            <span>Tỷ lệ chu kỳ Máy bơm lọc (GPIO 25) hoạt động</span>
            <span class="mono" style="font-weight:600">${pumpDuty}%</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pumpDuty}%"></div></div>
        </div>
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:6px">
            <span>Tỷ lệ chu kỳ Đèn thủy sinh (GPIO 26) bật sáng</span>
            <span class="mono" style="font-weight:600">${lightDuty}%</span>
          </div>
          <div class="progress-track"><div class="progress-fill warning" style="width:${lightDuty}%"></div></div>
        </div>
        <div class="kv-list" style="margin-top:4px">
          <div class="kv-row">
            <span class="kv-key">Số mẫu đang phân tích</span>
            <span class="kv-val mono">${subset.length} mẫu</span>
          </div>
          <div class="kv-row">
            <span class="kv-key">Bản ghi Buffer Offline được đồng bộ lại</span>
            <span class="kv-val mono">${subset.filter(x => x.offline).length} mẫu</span>
          </div>
        </div>
      </div>
    `;
  }
}

export function exportAnalyticsCSV() {
  const list = store.historyEntries;
  if (!list.length) {
    store.emitToast("warning", "Chưa có dữ liệu lịch sử để xuất CSV.");
    return;
  }

  let csv = "\uFEFFNgày,Thời gian,TDS (ppm),Độ đục (%),Máy bơm,Đèn chiếu,Đánh giá TDS,Đánh giá Độ đục,Nguồn ghi\n";
  [...list].reverse().forEach(e => {
    const d = e.ts ? new Date(e.ts * 1000) : null;
    const dateStr = d ? d.toLocaleDateString("vi-VN") : "";
    const timeStr = e.t || (d ? d.toLocaleTimeString("vi-VN") : "");
    const tds = Math.round(e.tds || 0);
    const turb = Math.round(e.turb || 0);
    const pump = e.pump ? "ON" : "OFF";
    const light = e.light ? "ON" : "OFF";
    const tdsSt = tds > store.telemetry.tdsTh ? "Vượt ngưỡng" : "Bình thường";
    const turbSt = turb > store.telemetry.turbTh ? "Vượt ngưỡng" : "Bình thường";
    const src = e.offline ? "Offline Buffer" : "Realtime";
    csv += `"${dateStr}","${timeStr}",${tds},${turb},"${pump}","${light}","${tdsSt}","${turbSt}","${src}"\n`;
  });

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const fileName = `BECA_Analytics_${new Date().toISOString().slice(0, 10)}.csv`;
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  store.emitToast("success", `Đã xuất tệp ${fileName} (${list.length} dòng).`);
}

