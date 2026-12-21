// src/db.js
// Lớp cơ sở dữ liệu SQLite sử dụng module gốc 'node:sqlite' (Node.js v22.5+)
// Lưu trữ bền vững trên ổ cứng: data/beca.db (Hỗ trợ multi-tank tank_id mở rộng trong tương lai)

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbFilePath), { recursive: true });

const db = new DatabaseSync(config.dbFilePath);

// Bật chế độ WAL (Write-Ahead Logging) để đọc/ghi đồng thời tốc độ cao, chống khóa file
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;

  -- 1. Bảng trạng thái thời gian thực của từng bể cá (mặc định tank_id = 'default')
  CREATE TABLE IF NOT EXISTS realtime_state (
    tank_id       TEXT PRIMARY KEY,
    tds           REAL,
    turbidity     REAL,
    pump_status   INTEGER NOT NULL DEFAULT 0,
    light_status  INTEGER NOT NULL DEFAULT 0,
    control_mode  INTEGER NOT NULL DEFAULT 0,
    light_mode    INTEGER NOT NULL DEFAULT 0,
    sensor_ok     INTEGER NOT NULL DEFAULT 1,
    esp_offline   INTEGER NOT NULL DEFAULT 0,
    esp_timestamp INTEGER,
    updated_at_ms INTEGER NOT NULL
  );

  -- 2. Bảng cấu hình điều khiển & OTA (tương ứng nhánh /config)
  CREATE TABLE IF NOT EXISTS device_config (
    tank_id          TEXT PRIMARY KEY,
    control_mode     INTEGER NOT NULL DEFAULT 0,
    light_mode       INTEGER NOT NULL DEFAULT 0,
    tds_th           REAL    NOT NULL DEFAULT 500,
    turb_th          REAL    NOT NULL DEFAULT 50,
    on_hour          INTEGER NOT NULL DEFAULT 7,
    off_hour         INTEGER NOT NULL DEFAULT 22,
    notif_muted      INTEGER NOT NULL DEFAULT 0,
    ota_version      TEXT    NOT NULL DEFAULT '4.5.0',
    ota_url          TEXT    NOT NULL DEFAULT '',
    ota_note         TEXT    NOT NULL DEFAULT '',
    ota_update_count INTEGER NOT NULL DEFAULT 0,
    ota_status       INTEGER NOT NULL DEFAULT 0,
    ota_progress     INTEGER NOT NULL DEFAULT 0,
    updated_at_ms    INTEGER NOT NULL
  );

  -- 3. Bảng lịch sử chuỗi thời gian cảm biến (tương ứng nhánh /History)
  CREATE TABLE IF NOT EXISTS sensor_history (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    tank_id       TEXT    NOT NULL DEFAULT 'default',
    record_key    TEXT,
    ts            INTEGER NOT NULL,
    time_str      TEXT,
    tds           REAL    NOT NULL,
    turb          REAL    NOT NULL,
    pump          INTEGER NOT NULL DEFAULT 0,
    light         INTEGER NOT NULL DEFAULT 0,
    is_offline    INTEGER NOT NULL DEFAULT 0,
    source        TEXT    NOT NULL DEFAULT 'esp32',
    created_at_ms INTEGER NOT NULL,
    UNIQUE(tank_id, ts, record_key)
  );

  CREATE INDEX IF NOT EXISTS idx_history_tank_ts ON sensor_history(tank_id, ts DESC);

  -- 4. Bảng nhật ký sự kiện hệ thống
  CREATE TABLE IF NOT EXISTS event_logs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    tank_id       TEXT    NOT NULL DEFAULT 'default',
    device        TEXT    NOT NULL,
    event_type    TEXT    NOT NULL,
    description   TEXT    NOT NULL,
    severity      TEXT    NOT NULL DEFAULT 'info',
    created_at_ms INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_events_created ON event_logs(created_at_ms DESC);
`);

// Đảm bảo bản ghi mặc định luôn tồn tại cho 'default' tank
const nowMs = Date.now();
db.prepare(`
  INSERT OR IGNORE INTO realtime_state (tank_id, updated_at_ms)
  VALUES ('default', ?)
`).run(nowMs);

db.prepare(`
  INSERT OR IGNORE INTO device_config (tank_id, updated_at_ms)
  VALUES ('default', ?)
`).run(nowMs);

// ── Prepared Statements ──────────────────────────────────────────────────────
const stmts = {
  getRealtime: db.prepare(`SELECT * FROM realtime_state WHERE tank_id = ?`),
  upsertRealtime: db.prepare(`
    INSERT INTO realtime_state (
      tank_id, tds, turbidity, pump_status, light_status,
      control_mode, light_mode, sensor_ok, esp_offline, esp_timestamp, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tank_id) DO UPDATE SET
      tds           = excluded.tds,
      turbidity     = excluded.turbidity,
      pump_status   = excluded.pump_status,
      light_status  = excluded.light_status,
      control_mode  = excluded.control_mode,
      light_mode    = excluded.light_mode,
      sensor_ok     = excluded.sensor_ok,
      esp_offline   = excluded.esp_offline,
      esp_timestamp = COALESCE(excluded.esp_timestamp, realtime_state.esp_timestamp),
      updated_at_ms = excluded.updated_at_ms
  `),

  getConfig: db.prepare(`SELECT * FROM device_config WHERE tank_id = ?`),
  upsertConfig: db.prepare(`
    INSERT INTO device_config (
      tank_id, control_mode, light_mode, tds_th, turb_th, on_hour, off_hour,
      notif_muted, ota_version, ota_url, ota_note, ota_update_count,
      ota_status, ota_progress, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tank_id) DO UPDATE SET
      control_mode     = excluded.control_mode,
      light_mode       = excluded.light_mode,
      tds_th           = excluded.tds_th,
      turb_th          = excluded.turb_th,
      on_hour          = excluded.on_hour,
      off_hour         = excluded.off_hour,
      notif_muted      = excluded.notif_muted,
      ota_version      = excluded.ota_version,
      ota_url          = excluded.ota_url,
      ota_note         = excluded.ota_note,
      ota_update_count = excluded.ota_update_count,
      ota_status       = excluded.ota_status,
      ota_progress     = excluded.ota_progress,
      updated_at_ms    = excluded.updated_at_ms
  `),

  insertHistory: db.prepare(`
    INSERT OR IGNORE INTO sensor_history (
      tank_id, record_key, ts, time_str, tds, turb, pump, light, is_offline, source, created_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),

  countHistory: db.prepare(`SELECT COUNT(*) AS total FROM sensor_history WHERE tank_id = ?`),
  countEvents:  db.prepare(`SELECT COUNT(*) AS total FROM event_logs WHERE tank_id = ?`),
  getLastHistoryTs: db.prepare(`SELECT MAX(ts) AS max_ts FROM sensor_history WHERE tank_id = ?`),

  insertEvent: db.prepare(`
    INSERT INTO event_logs (tank_id, device, event_type, description, severity, created_at_ms)
    VALUES (?, ?, ?, ?, ?, ?)
  `),

  getRecentEvents: db.prepare(`
    SELECT * FROM event_logs WHERE tank_id = ? ORDER BY created_at_ms DESC LIMIT ?
  `),

  clearEvents: db.prepare(`DELETE FROM event_logs WHERE tank_id = ?`)
};

// ── Chuyển đổi sang định dạng JSON chuẩn khớp 100% Firebase schema ──────────

function formatRealtimeFirebaseShape(row) {
  if (!row) return null;
  return {
    TDS: row.tds,
    Turbidity: row.turbidity,
    PumpStatus: Boolean(row.pump_status),
    LightStatus: Boolean(row.light_status),
    ControlMode: row.control_mode,
    LightMode: row.light_mode,
    sensorOk: Boolean(row.sensor_ok),
    offline: Boolean(row.esp_offline),
    Timestamp: row.esp_timestamp || Math.floor(row.updated_at_ms / 1000),
    updatedAtMs: row.updated_at_ms
  };
}

function formatConfigFirebaseShape(row) {
  if (!row) return null;
  return {
    ControlMode: row.control_mode,
    LightMode: row.light_mode,
    tdsTh: row.tds_th,
    turbTh: row.turb_th,
    onHour: row.on_hour,
    offHour: row.off_hour,
    notifMuted: Boolean(row.notif_muted),
    otaVersion: row.ota_version,
    otaUrl: row.ota_url,
    otaNote: row.ota_note,
    otaUpdateCount: row.ota_update_count,
    updatedAtMs: row.updated_at_ms
  };
}

function formatOtaStatusShape(row) {
  if (!row) return { status: 0, progress: 0 };
  return {
    status: row.ota_status || 0,
    progress: row.ota_progress || 0
  };
}

// ── Public Repository API ────────────────────────────────────────────────────

function getRealtime(tankId = 'default') {
  const row = stmts.getRealtime.get(tankId);
  return formatRealtimeFirebaseShape(row);
}

function saveRealtime(payload, tankId = 'default', autoAppendHistory = false) {
  const cur = stmts.getRealtime.get(tankId) || {};
  const tds = payload.TDS !== undefined ? payload.TDS : (payload.tds !== undefined ? payload.tds : cur.tds ?? null);
  const turb = payload.Turbidity !== undefined ? payload.Turbidity : (payload.turb !== undefined ? payload.turb : cur.turbidity ?? null);
  const pump = payload.PumpStatus !== undefined ? Boolean(payload.PumpStatus) : (payload.pump !== undefined ? Boolean(payload.pump) : Boolean(cur.pump_status));
  const light = payload.LightStatus !== undefined ? Boolean(payload.LightStatus) : (payload.light !== undefined ? Boolean(payload.light) : Boolean(cur.light_status));
  const ctrlMode = payload.ControlMode !== undefined ? Number(payload.ControlMode) : (cur.control_mode ?? 0);
  const lightMode = payload.LightMode !== undefined ? Number(payload.LightMode) : (cur.light_mode ?? 0);
  const sensorOk = payload.sensorOk !== undefined ? Boolean(payload.sensorOk) : (cur.sensor_ok !== undefined ? Boolean(cur.sensor_ok) : true);
  const offline = payload.offline !== undefined ? Boolean(payload.offline) : false;
  const ts = payload.Timestamp !== undefined ? Number(payload.Timestamp) : Math.floor(Date.now() / 1000);
  const updatedMs = Date.now();

  stmts.upsertRealtime.run(
    tankId,
    tds !== null ? Number(tds) : null,
    turb !== null ? Number(turb) : null,
    pump ? 1 : 0,
    light ? 1 : 0,
    ctrlMode,
    lightMode,
    sensorOk ? 1 : 0,
    offline ? 1 : 0,
    ts,
    updatedMs
  );

  // Tự động lưu bản ghi vào bảng sensor_history nếu ESP32 gửi trực tiếp (mỗi >= 30 giây 1 điểm lịch sử)
  if (autoAppendHistory && tds !== null && turb !== null && sensorOk) {
    const lastTs = stmts.getLastHistoryTs.get(tankId)?.max_ts || 0;
    if (ts - lastTs >= 30) {
      const timeStr = new Date(ts * 1000).toLocaleTimeString('vi-VN', { hour12: false });
      insertHistoryRecord({
        ts,
        t: timeStr,
        tds: Number(tds),
        turb: Number(turb),
        pump,
        light,
        offline,
        recordKey: `auto_${ts}`,
        source: 'direct_esp32'
      }, tankId);
    }
  }

  return getRealtime(tankId);
}

function getConfig(tankId = 'default') {
  const row = stmts.getConfig.get(tankId);
  return formatConfigFirebaseShape(row);
}

function getOtaStatus(tankId = 'default') {
  const row = stmts.getConfig.get(tankId);
  return formatOtaStatusShape(row);
}

function updateConfig(partial, tankId = 'default') {
  const cur = stmts.getConfig.get(tankId) || {};
  const next = {
    control_mode:     partial.ControlMode !== undefined ? Number(partial.ControlMode) : (cur.control_mode ?? 0),
    light_mode:       partial.LightMode !== undefined ? Number(partial.LightMode) : (cur.light_mode ?? 0),
    tds_th:           partial.tdsTh !== undefined ? Number(partial.tdsTh) : (cur.tds_th ?? 500),
    turb_th:          partial.turbTh !== undefined ? Number(partial.turbTh) : (cur.turb_th ?? 50),
    on_hour:          partial.onHour !== undefined ? Number(partial.onHour) : (cur.on_hour ?? 7),
    off_hour:         partial.offHour !== undefined ? Number(partial.offHour) : (cur.off_hour ?? 22),
    notif_muted:      partial.notifMuted !== undefined ? (partial.notifMuted ? 1 : 0) : (cur.notif_muted ?? 0),
    ota_version:      partial.otaVersion !== undefined ? String(partial.otaVersion) : (cur.ota_version ?? '4.5.0'),
    ota_url:          partial.otaUrl !== undefined ? String(partial.otaUrl) : (cur.ota_url ?? ''),
    ota_note:         partial.otaNote !== undefined ? String(partial.otaNote) : (cur.ota_note ?? ''),
    ota_update_count: partial.otaUpdateCount !== undefined ? Number(partial.otaUpdateCount) : (cur.ota_update_count ?? 0),
    ota_status:       partial.otaStatus !== undefined ? Number(partial.otaStatus) : (cur.ota_status ?? 0),
    ota_progress:     partial.otaProgress !== undefined ? Number(partial.otaProgress) : (cur.ota_progress ?? 0)
  };

  stmts.upsertConfig.run(
    tankId,
    next.control_mode,
    next.light_mode,
    next.tds_th,
    next.turb_th,
    next.on_hour,
    next.off_hour,
    next.notif_muted,
    next.ota_version,
    next.ota_url,
    next.ota_note,
    next.ota_update_count,
    next.ota_status,
    next.ota_progress,
    Date.now()
  );

  return getConfig(tankId);
}

function insertHistoryRecord(rec, tankId = 'default') {
  const ts = Number(rec.ts || Math.floor(Date.now() / 1000));
  const key = rec.recordKey ? String(rec.recordKey) : `k_${ts}`;
  const timeStr = rec.t || new Date(ts * 1000).toLocaleTimeString('vi-VN', { hour12: false });
  const info = stmts.insertHistory.run(
    tankId,
    key,
    ts,
    timeStr,
    Number(rec.tds ?? 0),
    Number(rec.turb ?? 0),
    rec.pump ? 1 : 0,
    rec.light ? 1 : 0,
    rec.offline ? 1 : 0,
    rec.source || 'esp32',
    Date.now()
  );
  return info.changes > 0;
}

function bulkImportHistoryMap(historyObj, tankId = 'default', source = 'firebase_sync') {
  if (!historyObj || typeof historyObj !== 'object') return 0;
  let inserted = 0;
  db.exec('BEGIN');
  try {
    for (const [key, item] of Object.entries(historyObj)) {
      if (!item || item.tds == null) continue;
      const changed = insertHistoryRecord({
        recordKey: key,
        ts: Number(item.ts || 0),
        t: item.t || '',
        tds: Number(item.tds),
        turb: Number(item.turb ?? 0),
        pump: Boolean(item.pump),
        light: Boolean(item.light),
        offline: Boolean(item.offline),
        source
      }, tankId);
      if (changed) inserted++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return inserted;
}

function queryHistory({ tankId = 'default', limit = 2000, fromTs = null, toTs = null, day = null } = {}) {
  const clauses = ['tank_id = ?'];
  const params = [tankId];

  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const startSec = Math.floor(new Date(`${day}T00:00:00`).getTime() / 1000);
    const endSec = startSec + 86399;
    clauses.push('ts BETWEEN ? AND ?');
    params.push(startSec, endSec);
  } else {
    if (fromTs !== null) { clauses.push('ts >= ?'); params.push(Number(fromTs)); }
    if (toTs !== null)   { clauses.push('ts <= ?'); params.push(Number(toTs)); }
  }

  const safeLimit = Math.max(1, Math.min(20000, Number(limit) || 2000));
  const sql = `
    SELECT * FROM (
      SELECT record_key, ts, time_str, tds, turb, pump, light, is_offline, source
      FROM sensor_history
      WHERE ${clauses.join(' AND ')}
      ORDER BY ts DESC
      LIMIT ${safeLimit}
    ) sub
    ORDER BY ts ASC
  `;

  const rows = db.prepare(sql).all(...params);
  return rows.map(r => ({
    key: r.record_key,
    ts: r.ts,
    t: r.time_str,
    tds: r.tds,
    turb: r.turb,
    pump: Boolean(r.pump),
    light: Boolean(r.light),
    offline: Boolean(r.is_offline),
    source: r.source
  }));
}

function addEvent({ tankId = 'default', device = 'Server', eventType = 'System', description = '', severity = 'info' }) {
  const tsMs = Date.now();
  const res = stmts.insertEvent.run(tankId, device, eventType, description, severity, tsMs);
  return {
    id: Number(res.lastInsertRowid),
    tankId,
    device,
    type: eventType,
    description,
    severity,
    timestamp: tsMs,
    timeStr: new Date(tsMs).toLocaleString('vi-VN')
  };
}

function getEvents(tankId = 'default', limit = 100) {
  const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 100));
  return stmts.getRecentEvents.all(tankId, safeLimit).map(r => ({
    id: `SRV-${r.id}`,
    tankId: r.tank_id,
    device: r.device,
    type: r.event_type,
    description: r.description,
    severity: r.severity,
    timestamp: r.created_at_ms,
    timeStr: new Date(r.created_at_ms).toLocaleString('vi-VN')
  }));
}

function clearEvents(tankId = 'default') {
  stmts.clearEvents.run(tankId);
}

function getStorageStats(tankId = 'default') {
  let fileBytes = 0;
  try {
    fileBytes = fs.statSync(config.dbFilePath).size;
  } catch (_) {}

  const totalHistory = stmts.countHistory.get(tankId)?.total || 0;
  const totalEvents  = stmts.countEvents.get(tankId)?.total || 0;
  const tanks = db.prepare(`SELECT DISTINCT tank_id FROM realtime_state`).all().map(r => r.tank_id);

  return {
    dbFilePath: config.dbFilePath,
    dbSizeBytes: fileBytes,
    dbSizeKB: +(fileBytes / 1024).toFixed(1),
    totalHistoryRecords: Number(totalHistory),
    totalEventLogs: Number(totalEvents),
    tanks
  };
}

module.exports = {
  db,
  getRealtime,
  saveRealtime,
  getConfig,
  getOtaStatus,
  updateConfig,
  insertHistoryRecord,
  bulkImportHistoryMap,
  queryHistory,
  addEvent,
  getEvents,
  clearEvents,
  getStorageStats
};

