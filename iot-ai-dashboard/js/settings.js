/* ==========================================================================
   js/settings.js — Page 7: System, Hardware (/config), AI & Profile Settings
   ========================================================================== */

import { store } from "./data.js";

let formHydratedOnce = false;

export function initSettings() {
  const providerSel = document.getElementById("setAiProvider");
  const modelSel    = document.getElementById("setAiModel");

  providerSel?.addEventListener("change", () => {
    populateModelOptions(providerSel.value);
  });

  // 1. Save ESP32 Hardware Config to Firebase /config
  document.getElementById("saveHardwareConfigBtn")?.addEventListener("click", async () => {
    const tdsTh   = Number(document.getElementById("setTdsThreshold")?.value || 350);
    const turbTh  = Number(document.getElementById("setTurbThreshold")?.value || 40);
    const onHour  = Number(document.getElementById("setLightOnHour")?.value || 7);
    const offHour = Number(document.getElementById("setLightOffHour")?.value || 22);
    try {
      await store.saveHardwareThresholds({ tdsTh, turbTh, onHour, offHour });
    } catch (err) {
      store.emitToast("danger", "Không thể lưu lên Firebase: " + err.message);
    }
  });

  // 2. Save AI Config
  document.getElementById("saveAiConfigBtn")?.addEventListener("click", () => {
    const provider = providerSel?.value || "groq";
    const model    = modelSel?.value || "llama-3.3-70b-versatile";
    const key      = document.getElementById("setAiApiKey")?.value || "";
    store.saveAiKey(key, provider, model);
  });

  // 3. Save General & Data Refresh Settings
  document.getElementById("saveGeneralSettingsBtn")?.addEventListener("click", () => {
    const systemName      = document.getElementById("setSystemName")?.value.trim() || "BECA Console";
    const refreshInterval = Number(document.getElementById("setRefreshInterval")?.value || 2000);
    const dataMode        = document.getElementById("setDataMode")?.value || "hybrid";
    store.updateSettings({ systemName, refreshInterval, dataMode });
    store.emitToast("success", "Đã cập nhật cài đặt hệ thống và chu kỳ làm mới.");
  });

  // 4. Save Profile & Notifications
  document.getElementById("saveProfileNotifBtn")?.addEventListener("click", () => {
    const userName           = document.getElementById("setUserName")?.value.trim() || "Administrator";
    const userRole           = document.getElementById("setUserRole")?.value.trim() || "System Administrator";
    const enableToasts       = Boolean(document.getElementById("setEnableToasts")?.checked);
    const enableOfflineAlert = Boolean(document.getElementById("setEnableOfflineAlert")?.checked);
    store.updateSettings({ userName, userRole, enableToasts, enableOfflineAlert });
    store.emitToast("success", "Đã lưu hồ sơ người vận hành và cấu hình thông báo.");
  });
}

function populateModelOptions(provider, currentModel) {
  const modelSel = document.getElementById("setAiModel");
  if (!modelSel) return;
  if (provider === "gemini") {
    modelSel.innerHTML = `
      <option value="gemini-2.5-flash">gemini-2.5-flash (Recommended)</option>
      <option value="gemini-1.5-flash">gemini-1.5-flash</option>
    `;
  } else {
    modelSel.innerHTML = `
      <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile (Recommended)</option>
      <option value="llama-3.1-8b-instant">llama-3.1-8b-instant (Low Latency)</option>
    `;
  }
  if (currentModel && [...modelSel.options].some(o => o.value === currentModel)) {
    modelSel.value = currentModel;
  }
}

export function renderSettings(topic) {
  const s = store.settings;
  const t = store.telemetry;

  // Sync Firebase /config values into inputs when received from cloud
  if (!formHydratedOnce || topic === "config") {
    setVal("setTdsThreshold", t.tdsTh);
    setVal("setTurbThreshold", t.turbTh);
    setVal("setLightOnHour", t.onHour);
    setVal("setLightOffHour", t.offHour);
  }

  if (!formHydratedOnce) {
    setVal("setAiProvider", s.aiProvider);
    populateModelOptions(s.aiProvider, s.aiModel);
    setVal("setAiApiKey", store.apiKey);
    setVal("setSystemName", s.systemName);
    setVal("setRefreshInterval", String(s.refreshInterval));
    setVal("setDataMode", s.dataMode);
    setVal("setUserName", s.userName);
    setVal("setUserRole", s.userRole);

    const c1 = document.getElementById("setEnableToasts");
    const c2 = document.getElementById("setEnableOfflineAlert");
    if (c1) c1.checked = Boolean(s.enableToasts);
    if (c2) c2.checked = Boolean(s.enableOfflineAlert);

    formHydratedOnce = true;
  }
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el && document.activeElement !== el) el.value = val;
}

