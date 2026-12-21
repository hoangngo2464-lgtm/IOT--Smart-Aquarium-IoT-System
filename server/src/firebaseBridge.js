// src/firebaseBridge.js
// Cầu nối đồng bộ & sao lưu hai chiều giữa Firebase Realtime Database và SQLite Server riêng

const config = require('./config');
const dbRepo = require('./db');
const wsHub = require('./wsHub');

class FirebaseSyncBridge {
  constructor() {
    this.enabled = config.firebaseAutoSync;
    this.firebaseUrl = config.firebaseDbUrl;
    this.intervalMs = config.firebaseSyncIntervalMs;
    this.timer = null;
    this.lastSyncAt = null;
    this.lastError = null;
    this.totalImportedHistory = 0;
    this.isSyncing = false;
    this._historyBootstrapped = false;
  }

  start() {
    if (!this.enabled) return;
    this.stop();
    // Đồng bộ toàn bộ ngay khi khởi động (bao gồm /History)
    this.pullAll({ includeFullHistory: true }).catch(() => {});

    this.timer = setInterval(() => {
      if (this.enabled) {
        this.pullAll({ includeFullHistory: !this._historyBootstrapped }).catch(() => {});
      }
    }, this.intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled) {
      this.start();
    } else {
      this.stop();
    }
    return this.getStatus();
  }

  getStatus() {
    return {
      enabled: this.enabled,
      firebaseUrl: this.firebaseUrl,
      intervalMs: this.intervalMs,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      totalImportedHistory: this.totalImportedHistory
    };
  }

  async pullAll({ includeFullHistory = false, tankId = 'default' } = {}) {
    if (this.isSyncing || !this.firebaseUrl) return this.getStatus();
    this.isSyncing = true;

    try {
      // 1. Kéo /realtime, /config, /ota_status song song
      const [rtRes, cfgRes, otaRes] = await Promise.all([
        fetch(`${this.firebaseUrl}/realtime.json`),
        fetch(`${this.firebaseUrl}/config.json`),
        fetch(`${this.firebaseUrl}/ota_status.json`)
      ]);

      if (rtRes.ok) {
        const rt = await rtRes.json();
        if (rt && typeof rt === 'object') {
          const prev = dbRepo.getRealtime(tankId);
          const saved = dbRepo.saveRealtime(rt, tankId, true);
          if (!prev || prev.Timestamp !== saved.Timestamp || prev.TDS !== saved.TDS || prev.Turbidity !== saved.Turbidity) {
            wsHub.broadcast('realtime', saved, tankId);
          }
        }
      }

      let mergedCfgPayload = {};
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        if (cfg && typeof cfg === 'object') mergedCfgPayload = { ...cfg };
      }
      if (otaRes.ok) {
        const ota = await otaRes.json();
        if (ota && typeof ota === 'object') {
          mergedCfgPayload.otaStatus = ota.status ?? 0;
          mergedCfgPayload.otaProgress = ota.progress ?? 0;
        }
      }
      if (Object.keys(mergedCfgPayload).length > 0) {
        const updatedCfg = dbRepo.updateConfig(mergedCfgPayload, tankId);
        wsHub.broadcast('config', updatedCfg, tankId);
      }

      // 2. Kéo toàn bộ /History khi khởi động hoặc khi người dùng bấm "Đồng bộ ngay"
      if (includeFullHistory) {
        const histRes = await fetch(`${this.firebaseUrl}/History.json`);
        if (histRes.ok) {
          const histMap = await histRes.json();
          if (histMap && typeof histMap === 'object') {
            const added = dbRepo.bulkImportHistoryMap(histMap, tankId, 'firebase_backup');
            this.totalImportedHistory += added;
            this._historyBootstrapped = true;
            if (added > 0) {
              dbRepo.addEvent({
                tankId,
                device: 'Firebase Bridge',
                eventType: 'System',
                description: `Đã sao lưu thêm ${added} bản ghi lịch sử từ Firebase về SQLite.`,
                severity: 'info'
              });
              wsHub.broadcast('history_imported', { added }, tankId);
            }
          }
        }
      }

      this.lastSyncAt = new Date().toISOString();
      this.lastError = null;
    } catch (err) {
      this.lastError = err.message;
    } finally {
      this.isSyncing = false;
    }

    return this.getStatus();
  }

  /// Đẩy ngược thay đổi cấu hình điều khiển lên Firebase khi đang chạy chế độ song song
  async pushConfigToFirebase(partialConfig) {
    if (!this.enabled || !this.firebaseUrl) return false;
    try {
      const clean = { ...partialConfig };
      delete clean.updatedAtMs;
      delete clean.otaStatus;
      delete clean.otaProgress;
      if (Object.keys(clean).length === 0) return true;

      const res = await fetch(`${this.firebaseUrl}/config.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clean)
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  }
}

module.exports = new FirebaseSyncBridge();

