/* ==========================================================================
   js/ai-monitoring.js — Page 4: AI Model Monitoring & Interactive Diagnostic
   ========================================================================== */

import { store } from "./data.js";
import { charts } from "./charts.js";
import { escapeHtml } from "./navigation.js";

let isInferring = false;

export function initAiMonitoring() {
  const runBtn = document.getElementById("runAiInferenceBtn");
  runBtn?.addEventListener("click", async () => {
    if (isInferring) return;
    isInferring = true;
    runBtn.disabled = true;
    runBtn.textContent = "Đang suy luận...";
    const badge = document.getElementById("aiModelStatusBadge");
    if (badge) { badge.className = "badge badge-primary"; badge.textContent = "Running Inference"; }

    try {
      await store.runAiDiagnostic();
    } catch (err) {
      store.emitToast("danger", "Lỗi gọi AI API: " + err.message);
    } finally {
      isInferring = false;
      runBtn.disabled = false;
      runBtn.textContent = "Chạy suy luận AI ngay";
      renderAiMonitoring();
    }
  });

  // Chat Q&A
  const chatInput = document.getElementById("aiChatInput");
  const sendBtn   = document.getElementById("aiChatSendBtn");

  const handleSendChat = async () => {
    const q = chatInput?.value.trim();
    if (!q) return;
    chatInput.value = "";
    appendChatBubble("user", q);

    sendBtn.disabled = true;
    sendBtn.textContent = "...";
    try {
      const reply = await store.askAiAssistant(q);
      appendChatBubble("assistant", reply);
    } catch (err) {
      appendChatBubble("assistant", "Không thể kết nối AI API: " + err.message);
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = "Gửi";
    }
  };

  sendBtn?.addEventListener("click", handleSendChat);
  chatInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSendChat();
    }
  });
}

function appendChatBubble(role, text) {
  const log = document.getElementById("aiChatLog");
  if (!log) return;
  const div = document.createElement("div");
  div.className = `chat-bubble ${role}`;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

export function renderAiMonitoring() {
  const s = store.settings;
  const hasKey = Boolean(store.apiKey);

  setText("aiInfoModelName", s.aiModel || "llama-3.3-70b-versatile");
  setText("aiInfoProvider", s.aiProvider === "gemini" ? "Google Gemini Generative API" : "Groq Cloud LPU Inference");

  const keyEl = document.getElementById("aiInfoKeyStatus");
  if (keyEl) {
    keyEl.innerHTML = hasKey
      ? `<span class="badge badge-online">Đã nạp API Key</span>`
      : `<span class="badge badge-warning">Chưa nhập Key (Đang dùng Rule Fallback)</span>`;
  }

  const statusBadge = document.getElementById("aiModelStatusBadge");
  if (statusBadge && !isInferring) {
    statusBadge.className = `badge ${hasKey ? "badge-online" : "badge-neutral"}`;
    statusBadge.textContent = hasKey ? "API Ready" : "Rule Fallback Mode";
  }

  const preds = store.aiPredictions;
  setText("aiPerfTotalRuns", preds.length);

  if (preds.length > 0) {
    const latest = preds[0];
    const avgLat = Math.round(preds.reduce((acc, p) => acc + (p.latencyMs || 0), 0) / preds.length);

    setText("aiPerfLatency", `${latest.latencyMs} ms`);
    setText("aiPerfAvgLatency", `${avgLat} ms`);

    const clsEl = document.getElementById("aiLatestClass");
    if (clsEl) {
      clsEl.textContent = `${latest.predClass} (${latest.source})`;
      clsEl.style.color = latest.predClass === "Optimal" ? "var(--success)"
        : latest.predClass === "Moderate" ? "var(--warning)"
        : "var(--danger)";
    }
    setText("aiLatestTs", latest.timestamp);
    setText("aiLatestConfPct", `${latest.confidence}%`);
    setText("aiLatestSummary", latest.summary);

    const bar = document.getElementById("aiLatestConfBar");
    if (bar) {
      bar.style.width = `${latest.confidence}%`;
      bar.className = `progress-fill ${latest.predClass === "Optimal" ? "success" : latest.predClass === "Moderate" ? "warning" : "danger"}`;
    }
  }

  // Class distribution counts
  const cOpt  = preds.filter(p => p.predClass === "Optimal").length;
  const cMod  = preds.filter(p => p.predClass === "Moderate").length;
  const cCrit = preds.filter(p => p.predClass === "Critical").length;
  charts.updateAiClassBar(cOpt, cMod, cCrit);

  // Prediction history list
  const histEl = document.getElementById("aiPredictionHistoryList");
  if (histEl) {
    if (!preds.length) {
      histEl.innerHTML = `<div class="state-box" style="padding:24px">Chưa có bản ghi dự đoán nào.</div>`;
    } else {
      histEl.innerHTML = preds.slice(0, 10).map(p => {
        const bCls = p.predClass === "Optimal" ? "badge-online"
          : p.predClass === "Moderate" ? "badge-warning"
          : "badge-danger";
        return `
          <div style="padding:10px 16px;border-bottom:1px solid var(--border);font-size:12px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="badge ${bCls}">${escapeHtml(p.predClass)} · ${p.confidence}%</span>
              <span class="mono" style="color:var(--text-muted)">${p.latencyMs} ms</span>
            </div>
            <div style="color:var(--text-secondary);margin-top:4px">${escapeHtml(p.summary)}</div>
          </div>
        `;
      }).join("");
    }
  }
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

