/* ==========================================================================
   js/ota.js — Dedicated OTA Firmware Deployment Center Controller
   ========================================================================== */

import { store } from "./data.js";
import { escapeHtml } from "./navigation.js";

const DEFAULT_GITHUB_BIN = "https://raw.githubusercontent.com/hoangngo2464-lgtm/IOT--Smart-Aquarium-IoT-System/main/beca_4.0.3.ino.bin";

function bumpSemver(verStr) {
  const clean = String(verStr || "4.0.6").replace(/^v/i, "").trim();
  const parts = clean.split(".").map(n => parseInt(n, 10));
  if (parts.length === 3 && parts.every(n => !Number.isNaN(n))) {
    parts[2] += 1;
    return parts.join(".");
  }
  return clean + ".1";
}

export function initOta() {
  document.getElementById("otaBumpVerBtn")?.addEventListener("click", () => {
    const inp = document.getElementById("otaCenterVerInput");
    if (!inp) return;
    inp.value = bumpSemver(inp.value || store.telemetry.otaVersion);
  });

  document.getElementById("otaPresetGithubBtn")?.addEventListener("click", () => {
    const verInp = document.getElementById("otaCenterVerInput");
    const urlInp = document.getElementById("otaCenterUrlInput");
    const noteInp = document.getElementById("otaCenterNoteInput");
    if (verInp && !verInp.value.trim()) verInp.value = bumpSemver(store.telemetry.otaVersion);
    if (urlInp) urlInp.value = DEFAULT_GITHUB_BIN;
    if (noteInp && !noteInp.value.trim()) noteInp.value = "Nạp bản Firmware chuẩn từ kho lưu trữ GitHub";
    store.emitToast("info", "Đã điền nhanh đường dẫn tệp .bin từ GitHub Repository.");
  });

  document.getElementById("otaResetQueueBtn")?.addEventListener("click", async () => {
    try {
      await store.cancelOtaQueue();
    } catch (err) {
      store.emitToast("danger", "Lỗi đặt lại OTA: " + err.message);
    }
  });

  document.getElementById("otaCenterDeployBtn")?.addEventListener("click", async () => {
    const chk = document.getElementById("otaSafetyConfirmChk");
    if (chk && !chk.checked) {
      store.emitToast("warning", "Vui lòng tích xác nhận an toàn phần cứng trước khi triển khai OTA.");
      return;
    }

    const version = document.getElementById("otaCenterVerInput")?.value.trim();
    const url     = document.getElementById("otaCenterUrlInput")?.value.trim();
    const note    = document.getElementById("otaCenterNoteInput")?.value.trim();

    try {
      await store.triggerOta({ version, url, note });
    } catch (err) {
      store.emitToast("danger", err.message);
    }
  });
}

export function renderOta() {
  const t = store.telemetry;
  const cleanVer = String(t.otaVersion || "4.0.0").replace(/^v/i, "");

  // Hero stats
  setText("otaHeroVersion", `v${cleanVer}`);
  setText("otaHeroCount", `${t.otaUpdateCount || 0} lần`);

  // ESP32 readiness badge
  const espBadge = document.getElementById("otaPageEspStateBadge");
  if (espBadge) {
    if (store.settings.dataMode === "simulation") {
      espBadge.className = "badge badge-warning";
      espBadge.textContent = "Simulation Mode";
    } else if (store.firebaseConnected && !t.espOffline) {
      espBadge.className = "badge badge-online";
      espBadge.textContent = "ESP32 Online · Sẵn sàng nạp ngay";
    } else {
      espBadge.className = "badge badge-warning";
      espBadge.textContent = "ESP32 Offline · Lệnh sẽ chờ trên BECA Server";
    }
  }

  // Pipeline Stepper & Progress Bar
  const pct = Math.max(0, Math.min(100, Number(t.otaProgress) || 0));
  const st  = Number(t.otaStatus) || 0;
  const hasQueuedUrl = Boolean(t.otaUrl && t.otaUrl.trim());

  setText("otaCenterProgressPct", `${pct}%`);
  const bar = document.getElementById("otaCenterProgressBar");
  const pipeBadge = document.getElementById("otaHeroPipelineBadge");
  const subText = document.getElementById("otaPipelineSubText");

  const s1 = document.getElementById("otaStep1");
  const s2 = document.getElementById("otaStep2");
  const s3 = document.getElementById("otaStep3");
  const s4 = document.getElementById("otaStep4");
  [s1, s2, s3, s4].forEach(el => { if (el) el.className = "ota-step"; });

  if (st === -1) {
    // Error state
    if (s1) s1.classList.add("done");
    if (s2) s2.classList.add("error");
    if (bar) { bar.style.width = `${Math.max(pct, 15)}%`; bar.className = "progress-fill danger"; }
    if (pipeBadge) { pipeBadge.className = "badge badge-danger"; pipeBadge.textContent = "Failed"; }
    if (subText) subText.textContent = "Cập nhật thất bại — Kiểm tra lại phân vùng OTA (Minimal SPIFFS 1.9MB with OTA) hoặc kết nối ESP32.";
  } else if (st === 3 || pct >= 100) {
    // Completed
    [s1, s2, s3, s4].forEach(el => { if (el) el.classList.add("done"); });
    if (bar) { bar.style.width = "100%"; bar.className = "progress-fill success"; }
    if (pipeBadge) { pipeBadge.className = "badge badge-online"; pipeBadge.textContent = "Completed"; }
    if (subText) subText.textContent = `Đã nạp thành công Firmware v${cleanVer} và khởi động lại vi điều khiển.`;
  } else if (st === 2 || st === 1 || hasQueuedUrl || pct > 0) {
    // In progress / Queued
    if (s1) s1.classList.add("done");
    if (pct < 25) {
      if (s2) s2.classList.add("active");
    } else {
      if (s2) s2.classList.add("done");
      if (s3) s3.classList.add("active");
    }
    if (bar) {
      bar.style.width = `${Math.max(pct, 8)}%`;
      bar.className = "progress-fill ota-animated";
    }
    if (pipeBadge) { pipeBadge.className = "badge badge-primary"; pipeBadge.textContent = pct > 0 ? `Flashing ${pct}%` : "Queued"; }
    if (subText) subText.textContent = hasQueuedUrl && pct <= 5
      ? "Đã ghi lệnh lên /config — Đang chờ ESP32 đọc cấu hình ở chu kỳ 5 giây tiếp theo..."
      : `ESP32 đang tải và ghi gói Firmware vào bộ nhớ Flash (${pct}%)...`;
  } else {
    // Idle
    if (bar) { bar.style.width = "0%"; bar.className = "progress-fill"; }
    if (pipeBadge) { pipeBadge.className = "badge badge-neutral"; pipeBadge.textContent = "Standby"; }
    if (subText) subText.textContent = "Hệ thống sẵn sàng. Nhập phiên bản mới và URL .bin bên dưới để bắt đầu.";
  }

  // Live Cloud /config & /ota_status readout
  setText("otaCloudVer", `v${cleanVer}`);
  const urlEl = document.getElementById("otaCloudUrl");
  if (urlEl) {
    urlEl.textContent = hasQueuedUrl ? t.otaUrl : "(Trống - Không có lệnh chờ)";
    urlEl.title = t.otaUrl || "";
  }
  setText("otaCloudNote", t.otaNote || "Không có ghi chú");
  setText("otaCloudStatus", `status=${st} · ${pct}%`);

  // History list
  const listEl = document.getElementById("otaReleaseHistoryList");
  if (listEl) {
    if (!store.otaHistory.length) {
      listEl.innerHTML = `<div class="state-box" style="padding:22px">Chưa có lệnh triển khai OTA nào trong trình duyệt này.</div>`;
    } else {
      listEl.innerHTML = store.otaHistory.map(item => `
        <div style="padding:10px 16px;border-bottom:1px solid var(--border);font-size:12px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="badge badge-primary mono">v${escapeHtml(item.version)}</span>
            <span class="mono" style="color:var(--text-muted);font-size:11px">${escapeHtml(item.timeStr)}</span>
          </div>
          <div style="color:var(--text-main);font-weight:500;margin-top:4px">${escapeHtml(item.note)}</div>
          <div class="mono" style="color:var(--text-muted);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(item.url)}</div>
        </div>
      `).join("");
    }
  }
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

