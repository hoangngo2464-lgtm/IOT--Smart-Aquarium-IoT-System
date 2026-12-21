/* ==========================================================================
   js/data.js — Unified Data Layer (Firebase RTDB + Simulation + LocalStorage)
   Designed for clean separation between UI Views and Backend Transport
   ========================================================================== */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.1/firebase-app.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.1/firebase-database.js";

/* ── Firebase Configuration (Project: beca3-43b1a) ───────────────────────── */
const FIREBASE_CONFIG = {
  apiKey:            "AIzaSyD5ABq6Ny1OCHYgvmSja8ir10-Ybg4Qlog",
  authDomain:        "beca3-43b1a.firebaseapp.com",
  databaseURL:       "https://beca3-43b1a-default-rtdb.firebaseio.com",
  projectId:         "beca3-43b1a",
  storageBucket:     "beca3-43b1a.firebasestorage.app",
  messagingSenderId: "370133272962",
  appId:             "1:370133272962:web:47ea557ed0914d5c70a79b"
};

const STORAGE_KEYS = {
  SETTINGS:    "beca_v5_settings",
  CUSTOM_DEVS: "beca_v5_devices",
  EVENTS:      "beca_v5_events",
  AI_PREDS:    "beca_v5_ai_preds",
  OTA_LOGS:    "beca_v5_ota_logs",
  AI_KEY:      "beca_groq_key" // Shared key compatible with existing web setup
};

const ESP_WATCHDOG_MS = 15000;

/* ── Default Persisted Settings ──────────────────────────────────────────── */
const DEFAULT_SETTINGS = {
  systemName:         "BECA Smart Aquarium IoT",
  refreshInterval:    2000,
  dataMode:           "local_server", // 'local_server' | 'hybrid' | 'firebase_only' | 'simulation'
  localServerUrl:     "https://botany-talisman-frugally.ngrok-free.dev",
  localServerKey:     "beca2026",
  userName:           "Ngô Bỉnh Hoàng",
  userRole:           "System Administrator",
  enableToasts:       true,
  enableOfflineAlert: true,
  aiProvider:         "groq",
  aiModel:            "llama-3.3-70b-versatile"
};

/* ── Core Hardware Device Definitions ────────────────────────────────────── */
const CORE_DEVICES = [
  {
    id: "ESP32-AQ-01",
    name: "ESP32 Aquarium Controller",
    type: "Microcontroller",
    ip: "Wi-Fi Station / RTDB",
    status: "online",
    source: "LIVE",
    core: true,
    lastActive: null,
    notes: "Vi điều khiển trung tâm ESP32 đọc ADC GPIO 34/35 và điều khiển Relay GPIO 25/26."
  },
  {
    id: "SNS-TDS-34",
    name: "Cảm biến TDS Nước",
    type: "Sensor",
    ip: "ADC1 / GPIO 34",
    status: "online",
    source: "LIVE",
    core: true,
    lastActive: null,
    notes: "Đo tổng chất rắn hòa tan trong nước (đơn vị: ppm)."
  },
  {
    id: "SNS-TRB-35",
    name: "Cảm biến Độ đục Quang học",
    type: "Sensor",
    ip: "ADC1 / GPIO 35",
    status: "online",
    source: "LIVE",
    core: true,
    lastActive: null,
    notes: "Đo tỷ lệ cản sáng / độ đục của nước bể cá (đơn vị: %)."
  },
  {
    id: "ACT-PMP-25",
    name: "Relay Máy bơm lọc tuần hoàn",
    type: "Actuator",
    ip: "Digital Out / GPIO 25",
    status: "online",
    source: "LIVE",
    core: true,
    lastActive: null,
    notes: "Hỗ trợ 3 chế độ: Tự động theo ngưỡng TDS/Độ đục (0), Bật cưỡng bức (1), Tắt (2)."
  },
  {
    id: "ACT-LED-26",
    name: "Relay Đèn LED Thủy sinh",
    type: "Actuator",
    ip: "Digital Out / GPIO 26",
    status: "online",
    source: "LIVE",
    core: true,
    lastActive: null,
    notes: "Hỗ trợ tự động bật/tắt theo khung giờ cấu hình hoặc điều khiển thủ công."
  },
  {
    id: "AUX-ENV-S1",
    name: "Node Môi trường & Điện năng (Mô phỏng)",
    type: "Virtual Node",
    ip: "Virtual Bus / Sim",
    status: "online",
    source: "SIMULATED",
    core: true,
    lastActive: null,
    notes: "Kênh mô phỏng phục vụ kiểm thử giao diện Temperature, Humidity, Voltage, Current."
  }
];

function safeLoadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function safeSaveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (_) { /* ignore storage quota errors */ }
}

/* ── Central Reactive Store ──────────────────────────────────────────────── */
class AquariumDataLayer {
  constructor() {
    this.settings = { ...DEFAULT_SETTINGS, ...safeLoadJSON(STORAGE_KEYS.SETTINGS, {}) };
    this.apiKey   = localStorage.getItem(STORAGE_KEYS.AI_KEY) || "";

    this.firebaseConnected = false;
    this.localServerConnected = false;
    this.db = null;
    this._localWs = null;

    this.telemetry = {
      tds: null,
      turbidity: null,
      pumpStatus: false,
      lightStatus: false,
      controlMode: 0,
      lightMode: 0,
      tdsTh: 350,
      turbTh: 40,
      onHour: 7,
      offHour: 22,
      sensorOk: true,
      espOffline: false,
      otaVersion: "4.5.0",
      otaUrl: "",
      otaNote: "",
      otaUpdateCount: 0,
      otaStatus: 0,
      otaProgress: 0,
      lastEspTimestamp: null,
      lastReceiveMs: null,

      // Auxiliary channels (explicitly marked as simulated)
      simTemp: 26.4,
      simHumidity: 68.0,
      simVoltage: 12.08,
      simCurrent: 0.22
    };

    // Min/Max tracker for Real-time Monitoring page
    this.extremes = {
      tds:       { min: null, max: null },
      turbidity: { min: null, max: null },
      simTemp:   { min: 26.0, max: 26.8 },
      simHumidity:{ min: 65.0, max: 71.0 },
      simVoltage:{ min: 11.95, max: 12.18 },
      simCurrent:{ min: 0.18, max: 0.25 }
    };

    // Live sliding window buffer (up to 60 samples)
    this.streamBuffer = [];

    // Full /History entries from Firebase
    this.historyEntries = [];

    // Custom user-added devices persisted in localStorage
    const savedCustom = safeLoadJSON(STORAGE_KEYS.CUSTOM_DEVS, []);
    this.customDevices = Array.isArray(savedCustom) ? savedCustom : [];

    // Event History
    const savedEvents = safeLoadJSON(STORAGE_KEYS.EVENTS, null);
    this.events = Array.isArray(savedEvents) && savedEvents.length ? savedEvents : [];

    // AI Predictions History
    const savedPreds = safeLoadJSON(STORAGE_KEYS.AI_PREDS, []);
    this.aiPredictions = Array.isArray(savedPreds) ? savedPreds : [];

    // OTA Deployment History
    const savedOta = safeLoadJSON(STORAGE_KEYS.OTA_LOGS, []);
    this.otaHistory = Array.isArray(savedOta) ? savedOta : [];

    this.subscribers = new Set();
    this.toastListeners = new Set();

    this._prevWarnTds = false;
    this._prevWarnTurb = false;
    this._watchdogOfflineFlag = false;
    this._simTimer = null;
  }

  /* ── Pub/Sub ───────────────────────────────────────────────────────────── */
  subscribe(fn) {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  onToast(fn) {
    this.toastListeners.add(fn);
  }

  notify(topic = "all") {
    this.subscribers.forEach(fn => {
      try { fn(topic, this); } catch (err) { console.error("[Store Subscriber]", err); }
    });
  }

  emitToast(type, message) {
    if (!this.settings.enableToasts && type !== "success" && type !== "info") return;
    this.toastListeners.forEach(fn => fn(type, message));
  }

  /* ── Initialization ────────────────────────────────────────────────────── */
  init() {
    if (!this.events.length) {
      this.logEvent({
        device: "BECA Console",
        type: "Device Connected",
        description: "Khởi tạo giao diện điều hành BECA IoT & AI Dashboard.",
        severity: "info",
        silent: true
      });
    }

    // Nếu mở trực tiếp từ cổng 4000 hoặc đường hầm Ngrok thì tự động kết nối về đúng Server hiện tại
    if (typeof window !== "undefined") {
      const host = window.location.hostname || "";
      if (window.location.port === "4000" || host.includes("ngrok")) {
        this.settings.dataMode = "local_server";
        this.settings.localServerUrl = window.location.origin;
      }
    }

    if (this.settings.dataMode === "local_server") {
      this._initLocalServer();
    } else {
      this._initFirebase();
    }
    this._startPeriodicLoop();
    this._startWatchdog();
    this.notify("init");
  }

  _localAuthHeaders(extra = {}) {
    const h = { "ngrok-skip-browser-warning": "true", ...extra };
    const key = this.settings.localServerKey || localStorage.getItem("beca_server_key") || "";
    if (key) h["X-BECA-KEY"] = key;
    return h;
  }

  _initLocalServer() {
    const baseHttp = (this.settings.localServerUrl || "https://botany-talisman-frugally.ngrok-free.dev").replace(/\/$/, "");
    const key = this.settings.localServerKey || localStorage.getItem("beca_server_key") || "";
    const qs = new URLSearchParams({ role: "client", key });
    const wsUrl = `${baseHttp.replace(/^http/i, "ws")}/ws?${qs.toString()}`;
    const headers = this._localAuthHeaders();

    // Tải snapshot ban đầu + lịch sử từ SQLite Server
    Promise.all([
      fetch(`${baseHttp}/api/realtime`, { headers }).then(r => r.ok ? r.json() : null),
      fetch(`${baseHttp}/api/config`, { headers }).then(r => r.ok ? r.json() : null),
      fetch(`${baseHttp}/api/history?limit=3000`, { headers }).then(r => r.ok ? r.json() : null)
    ]).then(([rt, cfg, hist]) => {
      if (rt) {
        this.localServerConnected = true;
        this.firebaseConnected = true;
        this._applyIncomingRealtime(rt);
        if (rt.wsDeviceOnline === true) {
          this.telemetry.espOffline = false;
          this._watchdogOfflineFlag = false;
          this.telemetry.lastReceiveMs = Date.now();
        } else if (rt.wsDeviceOnline === false) {
          this.telemetry.espOffline = true;
        }
      }
      if (cfg) this._applyIncomingConfig(cfg);
      if (hist && Array.isArray(hist.entries)) {
        this.historyEntries = hist.entries;
      }
      this.notify("history");
    }).catch(err => {
      console.warn("[Local Server Fetch Error]", err);
      this.localServerConnected = false;
      this.notify("connection");
    });

    // Mở kết nối WebSocket thời gian thực 2 chiều
    try {
      if (this._localWs) this._localWs.close();
      const ws = new WebSocket(wsUrl);
      this._localWs = ws;

      ws.onopen = () => {
        this.localServerConnected = true;
        this.firebaseConnected = true;
        this.notify("connection");
      };

      ws.onmessage = (ev) => {
        if (this.settings.dataMode !== "local_server") return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg.event === "init_snapshot" && msg.data) {
            if (msg.data.realtime) this._applyIncomingRealtime(msg.data.realtime);
            if (msg.data.config)   this._applyIncomingConfig(msg.data.config);
            if (msg.data.esp32Online === true) {
              this.telemetry.espOffline = false;
              this._watchdogOfflineFlag = false;
              this.telemetry.lastReceiveMs = Date.now();
            } else if (msg.data.esp32Online === false) {
              this.telemetry.espOffline = true;
            }
            if (msg.data.ota_status) {
              this.telemetry.otaStatus = Number(msg.data.ota_status.status || 0);
              this.telemetry.otaProgress = Number(msg.data.ota_status.progress || 0);
            }
            this.notify("realtime");
          } else if (msg.event === "device_status" && msg.data) {
            const online = Boolean(msg.data.online);
            this.telemetry.espOffline = !online;
            if (online) {
              this._watchdogOfflineFlag = false;
              this.telemetry.lastReceiveMs = Date.now();
            }
            this.notify("connection");
          } else if (msg.event === "realtime" && msg.data) {
            this._applyIncomingRealtime(msg.data);
            this.notify("realtime");
          } else if (msg.event === "config" && msg.data) {
            this._applyIncomingConfig(msg.data);
            this.notify("config");
          } else if (msg.event === "ota_status" && msg.data) {
            this.telemetry.otaStatus = Number(msg.data.status || 0);
            this.telemetry.otaProgress = Number(msg.data.progress || 0);
            this.notify("ota");
          } else if (msg.event === "history_append" || msg.event === "history_imported") {
            fetch(`${baseHttp}/api/history?limit=3000`, { headers: this._localAuthHeaders() })
              .then(r => r.json())
              .then(h => {
                if (h && Array.isArray(h.entries)) {
                  this.historyEntries = h.entries;
                  this.notify("history");
                }
              }).catch(() => {});
          }
        } catch (_) {}
      };

      ws.onclose = (ev) => {
        this.localServerConnected = false;
        this.notify("connection");
        if (ev.code !== 4001 && this.settings.dataMode === "local_server") {
          setTimeout(() => {
            if (this.settings.dataMode === "local_server") this._initLocalServer();
          }, 3000);
        }
      };
    } catch (e) {
      console.warn("[Local WS Error]", e);
    }
  }

  _applyIncomingRealtime(d) {
    this.telemetry.tds         = d.TDS != null ? Number(d.TDS) : null;
    this.telemetry.turbidity   = d.Turbidity != null ? Number(d.Turbidity) : null;
    this.telemetry.pumpStatus  = Boolean(d.PumpStatus);
    this.telemetry.lightStatus = Boolean(d.LightStatus);
    if (d.ControlMode != null) this.telemetry.controlMode = Number(d.ControlMode);
    if (d.LightMode != null)   this.telemetry.lightMode   = Number(d.LightMode);
    this.telemetry.sensorOk    = d.sensorOk !== false;
    this.telemetry.espOffline  = Boolean(d.offline);
    if (d.Timestamp) {
      this.telemetry.lastEspTimestamp = Number(d.Timestamp);
    }
    if (!this.telemetry.espOffline) {
      this.telemetry.lastReceiveMs = Date.now();
      this._watchdogOfflineFlag = false;
    }
    this._updateExtremes("tds", this.telemetry.tds);
    this._updateExtremes("turbidity", this.telemetry.turbidity);
    this._evaluateThresholds();
  }

  _applyIncomingConfig(c) {
    if (c.ControlMode != null)    this.telemetry.controlMode    = Number(c.ControlMode);
    if (c.LightMode != null)      this.telemetry.lightMode      = Number(c.LightMode);
    if (c.tdsTh != null)          this.telemetry.tdsTh          = Number(c.tdsTh);
    if (c.turbTh != null)         this.telemetry.turbTh         = Number(c.turbTh);
    if (c.onHour != null)         this.telemetry.onHour         = Number(c.onHour);
    if (c.offHour != null)        this.telemetry.offHour        = Number(c.offHour);
    if (c.otaVersion != null)     this.telemetry.otaVersion     = String(c.otaVersion);
    if (c.otaUrl != null)         this.telemetry.otaUrl         = String(c.otaUrl);
    if (c.otaNote != null)        this.telemetry.otaNote        = String(c.otaNote);
    if (c.otaUpdateCount != null) this.telemetry.otaUpdateCount = Number(c.otaUpdateCount);
  }

  async _patchLocalServerConfig(payload) {
    // Ưu tiên gửi lệnh ngay qua WebSocket đang mở (tức thì <1s & 0 tốn request HTTP Ngrok)
    if (this._localWs && this._localWs.readyState === 1) {
      this._localWs.send(JSON.stringify({ type: "set_config", data: payload }));
      return;
    }
    const baseHttp = (this.settings.localServerUrl || "https://botany-talisman-frugally.ngrok-free.dev").replace(/\/$/, "");
    const res = await fetch(`${baseHttp}/api/config`, {
      method: "PATCH",
      headers: this._localAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`Local Server HTTP ${res.status}`);
  }

  _initFirebase() {
    if (this.settings.dataMode === "simulation") {
      this._seedSimulationHistoryIfEmpty();
      return;
    }

    try {
      const app = initializeApp(FIREBASE_CONFIG);
      this.db = getDatabase(app);

      // 1. /realtime listener
      onValue(ref(this.db, "realtime"), (snap) => {
        if (this.settings.dataMode === "simulation") return;
        const d = snap.val();
        if (!d) return;

        this.firebaseConnected = true;
        this.telemetry.tds         = d.TDS != null ? Number(d.TDS) : null;
        this.telemetry.turbidity   = d.Turbidity != null ? Number(d.Turbidity) : null;
        this.telemetry.pumpStatus  = Boolean(d.PumpStatus);
        this.telemetry.lightStatus = Boolean(d.LightStatus);
        if (d.ControlMode != null) this.telemetry.controlMode = Number(d.ControlMode);
        if (d.LightMode != null)   this.telemetry.lightMode   = Number(d.LightMode);
        this.telemetry.sensorOk    = d.sensorOk !== false;
        this.telemetry.espOffline  = Boolean(d.offline);

        if (d.Timestamp) {
          this.telemetry.lastEspTimestamp = Number(d.Timestamp);
          this.telemetry.lastReceiveMs = Date.now();

          if (this._watchdogOfflineFlag) {
            this._watchdogOfflineFlag = false;
            this.logEvent({
              device: "ESP32-AQ-01",
              type: "Device Connected",
              description: "ESP32 đã khôi phục kết nối và gửi gói tin /realtime.",
              severity: "info"
            });
          }
        }

        this._updateExtremes("tds", this.telemetry.tds);
        this._updateExtremes("turbidity", this.telemetry.turbidity);
        this._evaluateThresholds();
        this.notify("realtime");
      }, (err) => {
        console.warn("[Firebase /realtime error]", err);
        this.firebaseConnected = false;
        this.notify("connection");
      });

      // 2. /config listener
      onValue(ref(this.db, "config"), (snap) => {
        const c = snap.val();
        if (!c) return;
        this.firebaseConnected = true;
        if (c.ControlMode != null)    this.telemetry.controlMode    = Number(c.ControlMode);
        if (c.LightMode != null)      this.telemetry.lightMode      = Number(c.LightMode);
        if (c.tdsTh != null)          this.telemetry.tdsTh          = Number(c.tdsTh);
        if (c.turbTh != null)         this.telemetry.turbTh         = Number(c.turbTh);
        if (c.onHour != null)         this.telemetry.onHour         = Number(c.onHour);
        if (c.offHour != null)        this.telemetry.offHour        = Number(c.offHour);
        if (c.otaVersion != null)     this.telemetry.otaVersion     = String(c.otaVersion);
        if (c.otaUrl != null)         this.telemetry.otaUrl         = String(c.otaUrl);
        if (c.otaNote != null)        this.telemetry.otaNote        = String(c.otaNote);
        if (c.otaUpdateCount != null) this.telemetry.otaUpdateCount = Number(c.otaUpdateCount);
        this.notify("config");
      });

      // 3. /ota_status listener
      onValue(ref(this.db, "ota_status"), (snap) => {
        const o = snap.val();
        if (!o) return;
        this.telemetry.otaStatus   = Number(o.status || 0);
        this.telemetry.otaProgress = Number(o.progress || 0);
        this.notify("ota");
      });

      // 4. /History listener (full multi-day history preserved for Day Slider)
      onValue(ref(this.db, "History"), (snap) => {
        if (this.settings.dataMode === "simulation") return;
        const raw = snap.val();
        if (!raw) return;
        const list = Object.values(raw)
          .filter(item => item && item.tds != null)
          .map(item => ({
            ts:      Number(item.ts || 0),
            t:       item.t || "",
            tds:     Number(item.tds || 0),
            turb:    Number(item.turb || 0),
            pump:    Boolean(item.pump),
            light:   Boolean(item.light),
            offline: Boolean(item.offline)
          }))
          .sort((a, b) => a.ts - b.ts);

        this.historyEntries = list;
        this.notify("history");
      });
    } catch (e) {
      console.error("[Firebase Init Error]", e);
      this.firebaseConnected = false;
      this.logEvent({
        device: "Firebase RTDB",
        type: "System Error",
        description: "Không thể khởi tạo kết nối Firebase: " + e.message,
        severity: "danger"
      });
    }
  }

  _updateExtremes(key, value) {
    if (value === null || Number.isNaN(value)) return;
    const rec = this.extremes[key];
    if (!rec) return;
    if (rec.min === null || value < rec.min) rec.min = value;
    if (rec.max === null || value > rec.max) rec.max = value;
  }

  _evaluateThresholds() {
    if (!this.telemetry.sensorOk) return;
    const { tds, turbidity, tdsTh, turbTh } = this.telemetry;

    const warnTds = tds !== null && tds > tdsTh;
    if (warnTds && !this._prevWarnTds) {
      this.logEvent({
        device: "SNS-TDS-34",
        type: "Threshold Warning",
        description: `Nồng độ TDS vượt ngưỡng cấu hình: ${Math.round(tds)} ppm (Ngưỡng ${tdsTh} ppm).`,
        severity: "warning"
      });
    }
    this._prevWarnTds = warnTds;

    const warnTurb = turbidity !== null && turbidity > turbTh;
    if (warnTurb && !this._prevWarnTurb) {
      this.logEvent({
        device: "SNS-TRB-35",
        type: "Threshold Warning",
        description: `Độ đục nước vượt ngưỡng cấu hình: ${Math.round(turbidity)}% (Ngưỡng ${turbTh}%).`,
        severity: "warning"
      });
    }
    this._prevWarnTurb = warnTurb;
  }

  /* ── Periodic Stream & Auxiliary Simulation Loop ───────────────────────── */
  _startPeriodicLoop() {
    if (this._simTimer) clearInterval(this._simTimer);
    const interval = Number(this.settings.refreshInterval) || 2000;

    this._simTimer = setInterval(() => {
      const mode = this.settings.dataMode;

      // Full simulation mode (when offline or demonstrating without hardware)
      if (mode === "simulation") {
        const baseTds = this.telemetry.tds ?? 235;
        const baseTurb = this.telemetry.turbidity ?? 16;
        this.telemetry.tds = Math.max(80, Math.min(580, +(baseTds + (Math.random() - 0.48) * 6).toFixed(1)));
        this.telemetry.turbidity = Math.max(4, Math.min(85, +(baseTurb + (Math.random() - 0.49) * 1.8).toFixed(1)));
        this.telemetry.sensorOk = true;
        this.telemetry.espOffline = false;
        this.telemetry.lastEspTimestamp = Math.floor(Date.now() / 1000);
        this.telemetry.lastReceiveMs = Date.now();
        this._updateExtremes("tds", this.telemetry.tds);
        this._updateExtremes("turbidity", this.telemetry.turbidity);
        this._evaluateThresholds();
      }

      // Auxiliary simulated channels (active in 'hybrid' and 'simulation')
      if (mode !== "firebase_only") {
        this.telemetry.simTemp = +(26.2 + Math.sin(Date.now() / 45000) * 0.6 + (Math.random() - 0.5) * 0.15).toFixed(2);
        this.telemetry.simHumidity = +(67.5 + Math.cos(Date.now() / 60000) * 2.5 + (Math.random() - 0.5) * 0.4).toFixed(1);
        this.telemetry.simVoltage = +(12.05 + (Math.random() - 0.5) * 0.08).toFixed(2);
        const loadCurrent = 0.18 + (this.telemetry.pumpStatus ? 0.46 : 0) + (this.telemetry.lightStatus ? 0.31 : 0) + (Math.random() - 0.5) * 0.03;
        this.telemetry.simCurrent = +loadCurrent.toFixed(2);

        this._updateExtremes("simTemp", this.telemetry.simTemp);
        this._updateExtremes("simHumidity", this.telemetry.simHumidity);
        this._updateExtremes("simVoltage", this.telemetry.simVoltage);
        this._updateExtremes("simCurrent", this.telemetry.simCurrent);
      }

      // Push sample to sliding stream buffer
      const nowLabel = new Date().toLocaleTimeString("vi-VN", { hour12: false });
      this.streamBuffer.push({
        time: nowLabel,
        tds: this.telemetry.tds,
        turbidity: this.telemetry.turbidity,
        temp: this.telemetry.simTemp,
        humidity: this.telemetry.simHumidity,
        voltage: this.telemetry.simVoltage,
        current: this.telemetry.simCurrent
      });
      if (this.streamBuffer.length > 40) this.streamBuffer.shift();

      this.notify("tick");
    }, interval);
  }

  _startWatchdog() {
    setInterval(() => {
      if (this.settings.dataMode === "simulation") return;
      if (!this.telemetry.lastReceiveMs) return;
      const elapsed = Date.now() - this.telemetry.lastReceiveMs;
      if (elapsed > ESP_WATCHDOG_MS && !this._watchdogOfflineFlag) {
        this._watchdogOfflineFlag = true;
        this.telemetry.espOffline = true;
        if (this.settings.enableOfflineAlert) {
          this.logEvent({
            device: "ESP32-AQ-01",
            type: "Device Disconnected",
            description: `Không nhận được gói tin từ ESP32 sau ${Math.round(elapsed / 1000)} giây.`,
            severity: "danger"
          });
        }
        this.notify("watchdog");
      }
    }, 3000);
  }

  _seedSimulationHistoryIfEmpty() {
    if (this.historyEntries.length > 0) return;
    const nowSec = Math.floor(Date.now() / 1000);
    const entries = [];
    // Generate 4 days of realistic sample points ONLY when user explicitly selects Simulation Mode
    for (let i = 4 * 48; i >= 0; i--) {
      const ts = nowSec - i * 1800; // every 30 min
      const d = new Date(ts * 1000);
      const tds = +(220 + Math.sin(i / 7) * 45 + (i % 5) * 3).toFixed(1);
      const turb = +(15 + Math.cos(i / 9) * 8 + (i % 4) * 1.2).toFixed(1);
      entries.push({
        ts,
        t: d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
        tds,
        turb: Math.max(2, turb),
        pump: tds > this.telemetry.tdsTh,
        light: d.getHours() >= 7 && d.getHours() < 22,
        offline: false
      });
    }
    this.historyEntries = entries;
    this.notify("history");
  }

  /* ── Computed Getters (Devices & Water Quality) ────────────────────────── */
  getWaterQualityScore() {
    const { tds, turbidity, tdsTh, turbTh, sensorOk } = this.telemetry;
    if (!sensorOk || (tds === null && turbidity === null)) {
      return { score: 0, label: "Chờ dữ liệu cảm biến", level: "neutral" };
    }
    const tdsRatio = tds !== null ? Math.min(1.4, tds / Math.max(1, tdsTh)) : 0.4;
    const turbRatio = turbidity !== null ? Math.min(1.4, turbidity / Math.max(1, turbTh)) : 0.3;
    const raw = Math.round(100 - (tdsRatio * 42 + turbRatio * 42));
    const score = Math.max(5, Math.min(100, raw));

    if (score >= 70 && tds <= tdsTh && turbidity <= turbTh) {
      return { score, label: "Ổn định (Optimal)", level: "success" };
    }
    if (score >= 45) {
      return { score, label: "Cần theo dõi (Moderate)", level: "warning" };
    }
    return { score, label: "Vượt ngưỡng (Critical)", level: "danger" };
  }

  getAllDevices() {
    const isOffline = this.settings.dataMode !== "simulation" &&
      (!this.firebaseConnected || this.telemetry.espOffline || this._watchdogOfflineFlag);
    const lastActiveStr = this.telemetry.lastEspTimestamp
      ? new Date(this.telemetry.lastEspTimestamp * 1000).toLocaleString("vi-VN")
      : (this.settings.dataMode === "simulation" ? new Date().toLocaleString("vi-VN") : "Chưa đồng bộ");

    const coreList = CORE_DEVICES
      .filter(d => !(this.settings.dataMode === "firebase_only" && d.source === "SIMULATED"))
      .map(dev => {
        const clone = { ...dev };
        if (dev.source === "SIMULATED") {
          clone.status = "online";
          clone.lastActive = new Date().toLocaleTimeString("vi-VN");
          return clone;
        }

        clone.lastActive = lastActiveStr;
        if (isOffline) {
          clone.status = "offline";
        } else if (!this.telemetry.sensorOk && (dev.id === "SNS-TDS-34" || dev.id === "SNS-TRB-35")) {
          clone.status = "error";
        } else if (dev.id === "SNS-TDS-34" && this.telemetry.tds !== null && this.telemetry.tds > this.telemetry.tdsTh) {
          clone.status = "warning";
        } else if (dev.id === "SNS-TRB-35" && this.telemetry.turbidity !== null && this.telemetry.turbidity > this.telemetry.turbTh) {
          clone.status = "warning";
        } else {
          clone.status = "online";
        }
        return clone;
      });

    return [...coreList, ...this.customDevices];
  }

  /* ── Device CRUD ───────────────────────────────────────────────────────── */
  addDevice(payload) {
    const all = this.getAllDevices();
    if (all.some(d => d.id.toLowerCase() === payload.id.toLowerCase())) {
      throw new Error(`Device ID "${payload.id}" đã tồn tại.`);
    }
    const newDev = {
      id: payload.id.trim(),
      name: payload.name.trim(),
      type: payload.type,
      ip: payload.ip.trim(),
      status: payload.status || "online",
      source: "CUSTOM",
      core: false,
      lastActive: new Date().toLocaleString("vi-VN"),
      notes: (payload.notes || "").trim()
    };
    this.customDevices.push(newDev);
    safeSaveJSON(STORAGE_KEYS.CUSTOM_DEVS, this.customDevices);
    this.logEvent({
      device: newDev.id,
      type: "Device Connected",
      description: `Đã thêm thiết bị mới "${newDev.name}" (${newDev.type}).`,
      severity: "info"
    });
    this.notify("devices");
    return newDev;
  }

  updateDevice(id, payload) {
    const idx = this.customDevices.findIndex(d => d.id === id);
    if (idx === -1) {
      throw new Error("Thiết bị phần cứng gốc được đồng bộ tự động từ mạch ESP32.");
    }
    this.customDevices[idx] = {
      ...this.customDevices[idx],
      name: payload.name.trim(),
      type: payload.type,
      ip: payload.ip.trim(),
      status: payload.status,
      notes: (payload.notes || "").trim(),
      lastActive: new Date().toLocaleString("vi-VN")
    };
    safeSaveJSON(STORAGE_KEYS.CUSTOM_DEVS, this.customDevices);
    this.logEvent({
      device: id,
      type: "Control Action",
      description: `Đã cập nhật cấu hình thiết bị "${payload.name}".`,
      severity: "info"
    });
    this.notify("devices");
  }

  deleteDevice(id) {
    const idx = this.customDevices.findIndex(d => d.id === id);
    if (idx === -1) {
      throw new Error("Không thể xóa node phần cứng mặc định của mạch ESP32.");
    }
    const removed = this.customDevices.splice(idx, 1)[0];
    safeSaveJSON(STORAGE_KEYS.CUSTOM_DEVS, this.customDevices);
    this.logEvent({
      device: id,
      type: "Device Disconnected",
      description: `Đã xóa thiết bị "${removed.name}" khỏi danh sách quản lý.`,
      severity: "warning"
    });
    this.notify("devices");
  }

  /* ── Hardware Control Commands (Firebase /config) ──────────────────────── */
  async setPumpControlMode(mode) {
    const m = Number(mode);
    this.telemetry.controlMode = m;
    if (m === 1) this.telemetry.pumpStatus = true;
    if (m === 2) this.telemetry.pumpStatus = false;

    if (this.settings.dataMode === "local_server") {
      await this._patchLocalServerConfig({ ControlMode: m });
    } else if (this.db && this.settings.dataMode !== "simulation") {
      await set(ref(this.db, "config/ControlMode"), m);
    }
    const labels = ["Tự động (Auto)", "Bật thủ công (ON)", "Tắt thủ công (OFF)"];
    this.logEvent({
      device: "ACT-PMP-25",
      type: "Control Action",
      description: `Chuyển chế độ Máy bơm sang: ${labels[m] || m}.`,
      severity: "info"
    });
    this.notify("control");
  }

  async setLightControlMode(mode) {
    const m = Number(mode);
    this.telemetry.lightMode = m;
    if (m === 1) this.telemetry.lightStatus = true;
    if (m === 2) this.telemetry.lightStatus = false;

    if (this.settings.dataMode === "local_server") {
      await this._patchLocalServerConfig({ LightMode: m });
    } else if (this.db && this.settings.dataMode !== "simulation") {
      await set(ref(this.db, "config/LightMode"), m);
    }
    const labels = ["Tự động theo lịch", "Bật thủ công (ON)", "Tắt thủ công (OFF)"];
    this.logEvent({
      device: "ACT-LED-26",
      type: "Control Action",
      description: `Chuyển chế độ Đèn chiếu sáng sang: ${labels[m] || m}.`,
      severity: "info"
    });
    this.notify("control");
  }

  async saveHardwareThresholds({ tdsTh, turbTh, onHour, offHour }) {
    this.telemetry.tdsTh = Number(tdsTh);
    this.telemetry.turbTh = Number(turbTh);
    this.telemetry.onHour = Number(onHour);
    this.telemetry.offHour = Number(offHour);

    if (this.settings.dataMode === "local_server") {
      await this._patchLocalServerConfig({
        tdsTh: this.telemetry.tdsTh,
        turbTh: this.telemetry.turbTh,
        onHour: this.telemetry.onHour,
        offHour: this.telemetry.offHour
      });
    } else if (this.db && this.settings.dataMode !== "simulation") {
      await Promise.all([
        set(ref(this.db, "config/tdsTh"), this.telemetry.tdsTh),
        set(ref(this.db, "config/turbTh"), this.telemetry.turbTh),
        set(ref(this.db, "config/onHour"), this.telemetry.onHour),
        set(ref(this.db, "config/offHour"), this.telemetry.offHour)
      ]);
    }
    this.logEvent({
      device: "ESP32-AQ-01",
      type: "Control Action",
      description: `Cập nhật ngưỡng TDS=${tdsTh}ppm, Độ đục=${turbTh}%, Lịch đèn ${onHour}h–${offHour}h.`,
      severity: "info"
    });
    this.emitToast("success", "Đã đồng bộ ngưỡng & lịch chiếu sáng lên Firebase.");
    this.notify("config");
  }

  async triggerOta({ version, url, note }) {
    if (!version || !url) throw new Error("Vui lòng nhập đầy đủ phiên bản và URL tệp .bin.");
    const cleanVer = version.replace(/^v/i, "").trim();
    this.telemetry.otaUrl = url;
    this.telemetry.otaNote = note || "";

    if (this.settings.dataMode === "local_server") {
      // Gửi lệnh OTA trực tiếp sang BECA Server -> đẩy tức thì xuống ESP32 qua WebSocket!
      this.telemetry.otaVersion = cleanVer;
      this.telemetry.otaStatus = 1;
      this.telemetry.otaProgress = 0;
      await this._patchLocalServerConfig({
        otaVersion: cleanVer,
        otaUrl: url,
        otaNote: note || "",
        otaStatus: 1,
        otaProgress: 0,
        otaUpdateCount: (this.telemetry.otaUpdateCount || 0) + 1
      });
    } else if (this.db && this.settings.dataMode !== "simulation") {
      await Promise.all([
        set(ref(this.db, "config/otaVersion"), cleanVer),
        set(ref(this.db, "config/otaUrl"), url),
        set(ref(this.db, "config/otaNote"), note || ""),
        set(ref(this.db, "ota_status"), { status: 1, progress: 5 })
      ]);
    } else {
      this.telemetry.otaVersion = cleanVer;
      this.telemetry.otaStatus = 2;
      this.telemetry.otaProgress = 100;
      this.telemetry.otaUpdateCount = (this.telemetry.otaUpdateCount || 0) + 1;
    }

    const logItem = {
      id: "OTA-" + Date.now().toString().slice(-5),
      version: cleanVer,
      url,
      note: note || "Cập nhật Firmware qua Wi-Fi",
      timeStr: new Date().toLocaleString("vi-VN"),
      espOnlineAtTrigger: !this.telemetry.espOffline
    };
    this.otaHistory.unshift(logItem);
    if (this.otaHistory.length > 30) this.otaHistory.pop();
    safeSaveJSON(STORAGE_KEYS.OTA_LOGS, this.otaHistory);

    this.logEvent({
      device: "ESP32-AQ-01",
      type: "Control Action",
      description: `Kích hoạt cập nhật Firmware OTA lên phiên bản v${cleanVer}.`,
      severity: "warning"
    });
    this.emitToast("success", `Đã gửi lệnh OTA v${cleanVer} xuống BECA Server & ESP32!`);
    this.notify("ota");
  }

  async cancelOtaQueue() {
    this.telemetry.otaUrl = "";
    this.telemetry.otaStatus = 0;
    this.telemetry.otaProgress = 0;
    if (this.settings.dataMode === "local_server") {
      await this._patchLocalServerConfig({
        otaUrl: "",
        otaStatus: 0,
        otaProgress: 0
      });
    } else if (this.db && this.settings.dataMode !== "simulation") {
      await Promise.all([
        set(ref(this.db, "config/otaUrl"), ""),
        set(ref(this.db, "ota_status"), { status: 0, progress: 0 })
      ]);
    }
    this.logEvent({
      device: "ESP32-AQ-01",
      type: "Control Action",
      description: "Đã hủy hàng đợi URL cập nhật OTA trên BECA Server.",
      severity: "info"
    });
    this.emitToast("info", "Đã đặt lại trạng thái OTA về chế độ chờ.");
    this.notify("ota");
  }

  /* ── AI Inference & Chat (Groq / Google Gemini) ────────────────────────── */
  async runAiDiagnostic() {
    const t0 = performance.now();
    const tdsVal = this.telemetry.tds !== null ? Math.round(this.telemetry.tds) : "N/A";
    const turbVal = this.telemetry.turbidity !== null ? Math.round(this.telemetry.turbidity) : "N/A";
    const provider = this.settings.aiProvider || "groq";
    const model = this.settings.aiModel || "llama-3.3-70b-versatile";

    // Transparent Rule Fallback if user has not set an API Key yet
    if (!this.apiKey) {
      const wq = this.getWaterQualityScore();
      const predClass = wq.level === "success" ? "Optimal" : wq.level === "warning" ? "Moderate" : "Critical";
      const latencyMs = Math.round(performance.now() - t0) + 4;
      const rec = {
        id: "AI-" + Date.now().toString().slice(-6),
        predClass,
        confidence: wq.score,
        latencyMs,
        source: "Rule Engine (Chưa nhập API Key)",
        summary: `Đánh giá theo ngưỡng vật lý: TDS=${tdsVal} ppm (ngưỡng ${this.telemetry.tdsTh}), Độ đục=${turbVal}% (ngưỡng ${this.telemetry.turbTh}%). Hãy nhập Groq/Gemini API Key ở trang Settings để gọi mô hình LLM thực.`,
        timestamp: new Date().toLocaleString("vi-VN")
      };
      this._recordAiPrediction(rec);
      return rec;
    }

    const prompt = `Bạn là hệ thống AI phân tích chất lượng nước bể cá IoT. Dữ liệu đo hiện tại: TDS=${tdsVal} ppm (ngưỡng tối đa ${this.telemetry.tdsTh} ppm), Độ đục=${turbVal}% (ngưỡng tối đa ${this.telemetry.turbTh}%), Máy bơm=${this.telemetry.pumpStatus ? "ON" : "OFF"}, Đèn=${this.telemetry.lightStatus ? "ON" : "OFF"}. Hãy trả lời DUY NHẤT một chuỗi JSON hợp lệ theo mẫu: {"predClass":"Optimal hoặc Moderate hoặc Critical","confidence":85,"summary":"Nhận xét chuyên môn ngắn gọn 1-2 câu bằng tiếng Việt và khuyến nghị xử lý"}`;

    const effectiveProvider = this.apiKey.trim().startsWith("AIza")
      ? "gemini"
      : (this.apiKey.trim().startsWith("gsk_") ? "groq" : provider);

    let rawText = "";
    if (effectiveProvider === "gemini") {
      const geminiModel = model.startsWith("gemini") ? model : "gemini-2.5-flash";
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${this.apiKey.trim()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(`Gemini HTTP ${res.status}: ${errBody?.error?.message || res.statusText}`);
      }
      const data = await res.json();
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    } else {
      rawText = await this._callGroqWithAutoModel(
        [{ role: "user", content: prompt }],
        0.2,
        320
      );
    }

    const latencyMs = Math.round(performance.now() - t0);
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : "{}");

    const validClasses = ["Optimal", "Moderate", "Critical"];
    const predClass = validClasses.includes(parsed.predClass) ? parsed.predClass : "Optimal";
    const confidence = Math.max(10, Math.min(99, Number(parsed.confidence) || 85));

    const rec = {
      id: "AI-" + Date.now().toString().slice(-6),
      predClass,
      confidence,
      latencyMs,
      source: `${provider.toUpperCase()} (${model})`,
      summary: parsed.summary || "Đã hoàn tất phân tích thông số bể cá.",
      timestamp: new Date().toLocaleString("vi-VN")
    };
    this._recordAiPrediction(rec);
    return rec;
  }

  _recordAiPrediction(rec) {
    this.aiPredictions.unshift(rec);
    if (this.aiPredictions.length > 50) this.aiPredictions.pop();
    safeSaveJSON(STORAGE_KEYS.AI_PREDS, this.aiPredictions);

    this.logEvent({
      device: "AI Classifier",
      type: "AI Detection",
      description: `Kết quả phân lớp: ${rec.predClass} (${rec.confidence}% confidence, ${rec.latencyMs} ms).`,
      severity: rec.predClass === "Critical" ? "danger" : rec.predClass === "Moderate" ? "warning" : "info"
    });
    this.notify("ai");
  }

  async askAiAssistant(question) {
    if (!this.apiKey) {
      return "Bạn chưa lưu API Key. Vui lòng mở trang Settings -> AI Configuration để nhập Groq hoặc Google Gemini API Key miễn phí.";
    }
    const tdsVal = this.telemetry.tds !== null ? Math.round(this.telemetry.tds) : "N/A";
    const turbVal = this.telemetry.turbidity !== null ? Math.round(this.telemetry.turbidity) : "N/A";
    const sysPrompt = `Bạn là chuyên gia kỹ thuật hệ thống bể cá thủy sinh IoT BECA. Trả lời ngắn gọn, chuyên nghiệp, không dùng quá nhiều ký tự trang trí. Thông số thực tế lúc này: TDS=${tdsVal} ppm (ngưỡng ${this.telemetry.tdsTh}), Độ đục=${turbVal}% (ngưỡng ${this.telemetry.turbTh}%), Máy bơm=${this.telemetry.pumpStatus ? "Đang chạy" : "Đang tắt"}, Đèn=${this.telemetry.lightStatus ? "Đang bật" : "Đang tắt"}.`;

    const effectiveProvider = this.apiKey.trim().startsWith("AIza")
      ? "gemini"
      : (this.apiKey.trim().startsWith("gsk_") ? "groq" : this.settings.aiProvider);

    if (effectiveProvider === "gemini") {
      const m = this.settings.aiModel.startsWith("gemini") ? this.settings.aiModel : "gemini-2.5-flash";
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${this.apiKey.trim()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${sysPrompt}\n\nCâu hỏi: ${question}` }] }] })
      });
      const data = await res.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || "Không nhận được phản hồi từ Gemini.";
    } else {
      return await this._callGroqWithAutoModel(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: question }
        ],
        0.35,
        450
      );
    }
  }

  async _callGroqWithAutoModel(messages, temperature = 0.2, maxTokens = 320) {
    const key = this.apiKey.trim();
    const deprecatedModels = ["mixtral-8x7b-32768", "llama3-70b-8192", "llama3-8b-8192"];
    const preferred = (this.settings.aiModel && !this.settings.aiModel.startsWith("gemini") && !deprecatedModels.includes(this.settings.aiModel))
      ? this.settings.aiModel
      : "llama-3.1-8b-instant";

    const attemptChat = async (modelId) => {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: modelId,
          messages,
          temperature,
          max_tokens: maxTokens
        })
      });
      if (res.ok) {
        const data = await res.json();
        return { ok: true, text: data.choices?.[0]?.message?.content || "{}" };
      }
      const errBody = await res.json().catch(() => ({}));
      return { ok: false, status: res.status, message: errBody?.error?.message || res.statusText };
    };

    const first = await attemptChat(preferred);
    if (first.ok) return first.text;

    // Nếu tài khoản Groq không có quyền model hiện tại (HTTP 404), tự động hỏi danh sách model khả dụng và thử lại
    if (first.status === 404) {
      const listRes = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (listRes.ok) {
        const listJson = await listRes.json();
        const models = (listJson.data || [])
          .map(m => m.id)
          .filter(id => id && !/whisper|guard|tts|playai|orpheus/i.test(id));
        const priority = ["llama-3.1-8b-instant", "llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"];
        const fallbackModel = priority.find(p => models.includes(p)) || models[0];
        if (fallbackModel && fallbackModel !== preferred) {
          const retry = await attemptChat(fallbackModel);
          if (retry.ok) {
            this.settings.aiModel = fallbackModel;
            safeSaveJSON(STORAGE_KEYS.SETTINGS, this.settings);
            this.notify("settings");
            return retry.text;
          }
          throw new Error(`Groq HTTP ${retry.status}: ${retry.message}`);
        }
      }
    }
    throw new Error(`Groq HTTP ${first.status}: ${first.message}`);
  }

  /* ── Events & Settings Management ──────────────────────────────────────── */
  logEvent({ device, type, description, severity = "info", silent = false }) {
    const entry = {
      id: "EVT-" + Date.now().toString().slice(-6) + "-" + Math.floor(Math.random() * 90 + 10),
      device,
      type,
      description,
      timestamp: Date.now(),
      timeStr: new Date().toLocaleString("vi-VN"),
      severity,
      unread: true
    };
    this.events.unshift(entry);
    if (this.events.length > 200) this.events.pop();
    safeSaveJSON(STORAGE_KEYS.EVENTS, this.events);

    if (!silent) {
      this.emitToast(severity, `${device}: ${description}`);
    }
    this.notify("events");
  }

  markAllEventsRead() {
    this.events.forEach(e => { e.unread = false; });
    safeSaveJSON(STORAGE_KEYS.EVENTS, this.events);
    this.notify("events");
  }

  clearAllEvents() {
    this.events = [];
    safeSaveJSON(STORAGE_KEYS.EVENTS, this.events);
    this.emitToast("info", "Đã xóa toàn bộ nhật ký sự kiện.");
    this.notify("events");
  }

  updateSettings(partial) {
    const prevMode = this.settings.dataMode;
    const prevRefresh = this.settings.refreshInterval;
    this.settings = { ...this.settings, ...partial };
    safeSaveJSON(STORAGE_KEYS.SETTINGS, this.settings);

    if (partial.dataMode && partial.dataMode !== prevMode) {
      if (partial.dataMode === "local_server") {
        this._initLocalServer();
      } else if (partial.dataMode === "simulation") {
        if (this._localWs) { this._localWs.close(); this._localWs = null; }
        this._seedSimulationHistoryIfEmpty();
      } else {
        if (this._localWs) { this._localWs.close(); this._localWs = null; }
        if (!this.db) this._initFirebase();
      }
    }
    if (partial.refreshInterval && partial.refreshInterval !== prevRefresh) {
      this._startPeriodicLoop();
    }
    this.notify("settings");
  }

  saveAiKey(key, provider, model) {
    this.apiKey = key.trim();
    localStorage.setItem(STORAGE_KEYS.AI_KEY, this.apiKey);
    this.updateSettings({ aiProvider: provider, aiModel: model });
    this.emitToast("success", "Đã lưu cấu hình AI thành công.");
  }
}

export const store = new AquariumDataLayer();

