/* ==========================================================================
   js/monitoring.js — Page 3: Real-time Monitoring
   Explicitly distinguishes Real Hardware (TDS/Turbidity) vs Simulated Aux
   ========================================================================== */

import { store } from "./data.js";
import { charts } from "./charts.js";
import { escapeHtml } from "./navigation.js";

let streamPaused = false;
let selectedChannelPair = "tds_turb";
let selectedNodeFilter = "all";

export function initMonitoring() {
  document.getElementById("monitorChannelSelect")?.addEventListener("change", (e) => {
    selectedChannelPair = e.target.value;
    renderMonitoring();
  });

  document.getElementById("monitorDeviceSelect")?.addEventListener("change", (e) => {
    selectedNodeFilter = e.target.value;
    renderMonitoring();
  });

  const pauseBtn = document.getElementById("monitorPauseBtn");
  pauseBtn?.addEventListener("click", () => {
    streamPaused = !streamPaused;
    pauseBtn.textContent = streamPaused ? "Tiếp tục" : "Tạm dừng";
    const badge = document.getElementById("monitorConnStatusBadge");
    if (badge) {
      badge.className = `badge ${streamPaused ? "badge-warning" : "badge-online"}`;
      badge.innerHTML = `<span class="status-dot"></span><span>${streamPaused ? "Paused" : "Streaming"}</span>`;
    }
  });
}

export function renderMonitoring() {
  populateDeviceSelector();

  const t = store.telemetry;
  const ex = store.extremes;
  const showSim = store.settings.dataMode !== "firebase_only";

  const cards = [
    {
      node: "SNS-TDS-34",
      title: "TDS Concentration",
      val: t.sensorOk && t.tds !== null ? Math.round(t.tds) : "---",
      unit: "ppm",
      min: ex.tds.min !== null ? Math.round(ex.tds.min) : "--",
      max: ex.tds.max !== null ? Math.round(ex.tds.max) : "--",
      source: "LIVE",
      alert: t.sensorOk && t.tds !== null && t.tds > t.tdsTh,
      statusText: !t.sensorOk ? "Sensor Fault" : (t.tds !== null && t.tds > t.tdsTh ? `Vượt ngưỡng (${Math.round(t.tdsTh)} ppm)` : "Normal")
    },
    {
      node: "SNS-TRB-35",
      title: "Optical Turbidity",
      val: t.sensorOk && t.turbidity !== null ? Math.round(t.turbidity) : "---",
      unit: "%",
      min: ex.turbidity.min !== null ? Math.round(ex.turbidity.min) : "--",
      max: ex.turbidity.max !== null ? Math.round(ex.turbidity.max) : "--",
      source: "LIVE",
      alert: t.sensorOk && t.turbidity !== null && t.turbidity > t.turbTh,
      statusText: !t.sensorOk ? "Sensor Fault" : (t.turbidity !== null && t.turbidity > t.turbTh ? `Vượt ngưỡng (${Math.round(t.turbTh * 10) / 10}%)` : "Normal")
    }
  ];

  if (showSim) {
    cards.push(
      {
        node: "AUX-ENV-S1",
        title: "Water Temperature",
        val: t.simTemp.toFixed(1),
        unit: "°C",
        min: ex.simTemp.min.toFixed(1),
        max: ex.simTemp.max.toFixed(1),
        source: "SIMULATED",
        alert: t.simTemp > 30 || t.simTemp < 22,
        statusText: "24.0–28.5°C Optimal"
      },
      {
        node: "AUX-ENV-S1",
        title: "Ambient Humidity",
        val: t.simHumidity.toFixed(1),
        unit: "%",
        min: ex.simHumidity.min.toFixed(1),
        max: ex.simHumidity.max.toFixed(1),
        source: "SIMULATED",
        alert: false,
        statusText: "Nominal"
      },
      {
        node: "AUX-ENV-S1",
        title: "Supply Voltage",
        val: t.simVoltage.toFixed(2),
        unit: "V",
        min: ex.simVoltage.min.toFixed(2),
        max: ex.simVoltage.max.toFixed(2),
        source: "SIMULATED",
        alert: t.simVoltage < 11.4,
        statusText: "12V DC Rail"
      },
      {
        node: "AUX-ENV-S1",
        title: "Load Current",
        val: t.simCurrent.toFixed(2),
        unit: "A",
        min: ex.simCurrent.min.toFixed(2),
        max: ex.simCurrent.max.toFixed(2),
        source: "SIMULATED",
        alert: t.simCurrent > 1.8,
        statusText: t.pumpStatus || t.lightStatus ? "Active Load" : "Idle Load"
      }
    );
  }

  const visibleCards = selectedNodeFilter === "all"
    ? cards
    : cards.filter(c => c.node === selectedNodeFilter);

  const grid = document.getElementById("monitorMetricsGrid");
  if (grid) {
    if (!visibleCards.length) {
      grid.innerHTML = `<div class="card" style="grid-column:1/-1"><div class="state-box">Thiết bị đang chọn là cơ cấu chấp hành (Relay), không phát sinh kênh đo ADC.</div></div>`;
    } else {
      grid.innerHTML = visibleCards.map(c => `
        <div class="stat-card" style="${c.alert ? "border-color:var(--danger)" : ""}">
          <div class="stat-top">
            <span class="stat-label">${escapeHtml(c.title)}</span>
            <span class="source-tag ${c.source === "LIVE" ? "real" : "sim"}">${c.source === "LIVE" ? "LIVE HARDWARE" : "SIMULATED"}</span>
          </div>
          <div class="stat-value-row">
            <span class="stat-value">${escapeHtml(c.val)}</span>
            <span class="stat-unit">${escapeHtml(c.unit)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--border);font-size:12px">
            <span class="mono" style="color:var(--text-secondary)">Min: ${escapeHtml(c.min)} · Max: ${escapeHtml(c.max)}</span>
            <span class="badge ${c.alert ? "badge-danger" : "badge-online"}">${escapeHtml(c.statusText)}</span>
          </div>
        </div>
      `).join("");
    }
  }

  if (!streamPaused) {
    const buf = store.streamBuffer;
    const labels = buf.map(b => b.time);

    if (selectedChannelPair === "temp_hum") {
      charts.updateRealtimeStream({
        labels,
        s1Label: "Temperature", s1Data: buf.map(b => b.temp), s1Unit: "°C",
        s2Label: "Humidity",    s2Data: buf.map(b => b.humidity), s2Unit: "%"
      });
    } else if (selectedChannelPair === "volt_curr") {
      charts.updateRealtimeStream({
        labels,
        s1Label: "Voltage", s1Data: buf.map(b => b.voltage), s1Unit: "V",
        s2Label: "Current", s2Data: buf.map(b => b.current), s2Unit: "A"
      });
    } else {
      charts.updateRealtimeStream({
        labels,
        s1Label: "TDS",       s1Data: buf.map(b => b.tds ?? 0), s1Unit: "ppm",
        s2Label: "Turbidity", s2Data: buf.map(b => b.turbidity ?? 0), s2Unit: "%"
      });
    }
  }
}

function populateDeviceSelector() {
  const sel = document.getElementById("monitorDeviceSelect");
  if (!sel) return;
  const devs = store.getAllDevices();
  const expected = ["all", ...devs.map(d => d.id)].join(",");
  if (sel.dataset.sig === expected) return;

  sel.dataset.sig = expected;
  sel.innerHTML = `<option value="all">Tất cả thiết bị đo (${devs.length})</option>` +
    devs.map(d => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.id)} — ${escapeHtml(d.name)}</option>`).join("");
  sel.value = selectedNodeFilter;
}

