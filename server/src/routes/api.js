// src/routes/api.js
// Hệ thống REST API bảo mật bằng API Key / Device Key:
//   1) Chuẩn REST hiện đại (/api/realtime, /api/config, /api/history, /api/events, /api/stats, /api/export/csv)
//   2) Tự động đẩy lệnh xuống mạch ESP32 ngay lập tức qua WebSocket (wsHub.pushToDevice)
//   3) Tương thích ngược Firebase REST (*.json) cho các phiên bản ESP32 cũ

const express = require('express');
const config = require('../config');
const dbRepo = require('../db');
const wsHub = require('../wsHub');
const firebaseBridge = require('../firebaseBridge');

const router = express.Router();

function extractRequestToken(req) {
  const authHeader = req.headers['authorization'] || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  return (
    req.headers['x-beca-key'] ||
    req.headers['x-api-key'] ||
    bearer ||
    req.query.key ||
    req.query.auth ||
    ''
  );
}

// Middleware bảo mật bắt buộc cho toàn bộ API dữ liệu & điều khiển
function requireAuth(req, res, next) {
  if (!config.apiSecretToken && !config.deviceKey) return next();
  const token = extractRequestToken(req);
  const validClient = config.apiSecretToken && token === config.apiSecretToken;
  const validDevice = config.deviceKey && token === config.deviceKey;
  if (!validClient && !validDevice) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Thiếu hoặc sai mã khóa bảo mật (X-BECA-KEY / key).'
    });
  }
  next();
}

function resolveTankId(req) {
  return String(req.params.tankId || req.query.tankId || 'default');
}

/* ============================================================================
   PHẦN 0: PUBLIC HEALTH & XÁC THỰC MẬT KHẨU
   ============================================================================ */

router.get('/api/health', (req, res) => {
  const tankId = resolveTankId(req);
  res.json({
    ok: true,
    service: 'BECA Self-Hosted IoT Server',
    version: '5.0.0',
    requiresAuth: Boolean(config.apiSecretToken),
    uptimeSec: Math.round(process.uptime()),
    wsClients: wsHub.getConnectedClientsCount(),
    wsDevices: wsHub.getConnectedDevicesCount(),
    esp32Online: wsHub.isDeviceOnline(tankId),
    ngrokUrl: global.__BECA_NGROK_URL || null,
    storage: dbRepo.getStorageStats(tankId),
    firebaseBridge: firebaseBridge.getStatus()
  });
});

router.post('/api/auth/verify', (req, res) => {
  const token = (req.body && req.body.key) || extractRequestToken(req);
  if (!config.apiSecretToken || token === config.apiSecretToken) {
    return res.json({ ok: true, message: 'Xác thực thành công.' });
  }
  return res.status(401).json({ ok: false, message: 'Sai mật khẩu quản trị Server.' });
});

/* ============================================================================
   PHẦN 1: MODERN REST API (/api/*) — BẢO VỆ BẰNG requireAuth
   ============================================================================ */

router.get('/api/sql-schema', requireAuth, (req, res) => {
  const tables = dbRepo.db.prepare(`
    SELECT name, sql FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `).all();
  const details = tables.map(t => {
    const cnt = dbRepo.db.prepare(`SELECT COUNT(*) AS c FROM "${t.name}"`).get()?.c || 0;
    const cols = dbRepo.db.prepare(`PRAGMA table_info("${t.name}")`).all();
    return {
      name: t.name,
      rowCount: Number(cnt),
      columns: cols.map(c => ({ name: c.name, type: c.type, pk: Boolean(c.pk), notnull: Boolean(c.notnull) }))
    };
  });
  const journalMode = dbRepo.db.prepare(`PRAGMA journal_mode`).get();
  res.json({
    engine: 'SQLite 3 (node:sqlite native)',
    journalMode: journalMode?.journal_mode || 'wal',
    dbPath: config.dbFilePath,
    tables: details
  });
});

// 1.1 Realtime Telemetry
router.get('/api/realtime', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const rt = dbRepo.getRealtime(tankId);
  res.json({ ...rt, wsDeviceOnline: wsHub.isDeviceOnline(tankId) });
});

router.post('/api/realtime', requireAuth, handleWriteRealtime);
router.put('/api/realtime', requireAuth, handleWriteRealtime);

function handleWriteRealtime(req, res) {
  const tankId = resolveTankId(req);
  const saved = dbRepo.saveRealtime(req.body || {}, tankId, true);
  wsHub.broadcast('realtime', saved, tankId);
  res.json(saved);
}

// 1.2 Device Configuration & Control Commands (/api/config)
router.get('/api/config', requireAuth, (req, res) => {
  res.json(dbRepo.getConfig(resolveTankId(req)));
});

router.post('/api/config', requireAuth, handleWriteConfig);
router.put('/api/config', requireAuth, handleWriteConfig);
router.patch('/api/config', requireAuth, handleWriteConfig);

async function handleWriteConfig(req, res) {
  const tankId = resolveTankId(req);
  const body = req.body || {};
  const updated = dbRepo.updateConfig(body, tankId);

  dbRepo.addEvent({
    tankId,
    device: 'Control API',
    eventType: 'Control Action',
    description: `Cập nhật cấu hình thiết bị: ${JSON.stringify(body)}`,
    severity: 'info'
  });

  // Phát tới toàn bộ Web/App đang mở
  wsHub.broadcast('config', updated, tankId);
  // Đẩy lệnh TỨC THÌ xuống mạch ESP32 qua WebSocket (< 1 giây)
  const pushedToEsp = wsHub.pushToDevice('config', updated, tankId);

  // Nếu đang bật cầu nối song song với Firebase, đẩy sang Firebase luôn
  if (tankId === 'default' && config.firebaseAutoSync) {
    await firebaseBridge.pushConfigToFirebase(body);
  }

  res.json({ ...updated, pushedToEsp });
}

// 1.3 OTA Status
router.get('/api/ota_status', requireAuth, (req, res) => {
  res.json(dbRepo.getOtaStatus(resolveTankId(req)));
});

router.put('/api/ota_status', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const { status = 0, progress = 0 } = req.body || {};
  dbRepo.updateConfig({ otaStatus: status, otaProgress: progress }, tankId);
  const ota = dbRepo.getOtaStatus(tankId);
  wsHub.broadcast('ota_status', ota, tankId);
  res.json(ota);
});

// 1.4 Historical Time-Series (/api/history?day=YYYY-MM-DD&limit=2000)
router.get('/api/history', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const rows = dbRepo.queryHistory({
    tankId,
    limit: req.query.limit || 3000,
    fromTs: req.query.from ? Number(req.query.from) : null,
    toTs: req.query.to ? Number(req.query.to) : null,
    day: req.query.day || null
  });
  res.json({
    tankId,
    count: rows.length,
    entries: rows
  });
});

router.post('/api/history', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const body = req.body || {};
  const inserted = dbRepo.insertHistoryRecord({
    recordKey: body.key || `api_${Date.now()}`,
    ts: body.ts || Math.floor(Date.now() / 1000),
    t: body.t,
    tds: body.tds ?? body.TDS ?? 0,
    turb: body.turb ?? body.Turbidity ?? 0,
    pump: body.pump ?? body.PumpStatus ?? false,
    light: body.light ?? body.LightStatus ?? false,
    offline: body.offline ?? false,
    source: 'direct_api'
  }, tankId);
  wsHub.broadcast('history_append', body, tankId);
  res.json({ ok: true, inserted });
});

// 1.5 Event Logs
router.get('/api/events', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  res.json(dbRepo.getEvents(tankId, req.query.limit || 100));
});

router.post('/api/events', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const b = req.body || {};
  const ev = dbRepo.addEvent({
    tankId,
    device: b.device || 'Client',
    eventType: b.type || 'System',
    description: b.description || '',
    severity: b.severity || 'info'
  });
  wsHub.broadcast('event', ev, tankId);
  res.json(ev);
});

router.delete('/api/events', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  dbRepo.clearEvents(tankId);
  res.json({ ok: true });
});

// 1.6 Export CSV & Backup SQLite File
router.get('/api/export/csv', requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const rows = dbRepo.queryHistory({ tankId, limit: 20000 });
  let csv = '\uFEFFNgày,Thời gian,TDS (ppm),Độ đục (%),Máy bơm,Đèn,Nguồn lưu\n';
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const d = r.ts ? new Date(r.ts * 1000).toLocaleDateString('vi-VN') : '';
    const t = r.t || (r.ts ? new Date(r.ts * 1000).toLocaleTimeString('vi-VN') : '');
    csv += `"${d}","${t}",${Math.round(r.tds)},${Math.round(r.turb)},"${r.pump ? 'ON' : 'OFF'}","${r.light ? 'ON' : 'OFF'}","${r.source}"\n`;
  }
  const fileName = `BECA_SQLite_History_${tankId}_${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(csv);
});

router.get('/api/export/sqlite', requireAuth, (req, res) => {
  res.download(config.dbFilePath, `beca_backup_${new Date().toISOString().slice(0, 10)}.db`);
});

// 1.7 Firebase Sync Controls
router.post('/api/sync/pull', requireAuth, async (req, res) => {
  const status = await firebaseBridge.pullAll({ includeFullHistory: true });
  res.json({
    ok: true,
    bridge: status,
    storage: dbRepo.getStorageStats('default')
  });
});

router.post('/api/sync/toggle', requireAuth, (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const status = firebaseBridge.setEnabled(enabled);
  res.json({ ok: true, bridge: status });
});

/* ============================================================================
   PHẦN 2: FIREBASE-COMPATIBLE ENDPOINTS (*.json) — BẢO VỆ BẰNG requireAuth
   ============================================================================ */

router.get(['/realtime.json', '/tanks/:tankId/realtime.json'], requireAuth, (req, res) => {
  res.json(dbRepo.getRealtime(resolveTankId(req)));
});

router.put(['/realtime.json', '/tanks/:tankId/realtime.json'], requireAuth, handleWriteRealtime);
router.patch(['/realtime.json', '/tanks/:tankId/realtime.json'], requireAuth, handleWriteRealtime);

router.get(['/config.json', '/tanks/:tankId/config.json'], requireAuth, (req, res) => {
  res.json(dbRepo.getConfig(resolveTankId(req)));
});

router.put(['/config.json', '/tanks/:tankId/config.json'], requireAuth, handleWriteConfig);
router.patch(['/config.json', '/tanks/:tankId/config.json'], requireAuth, handleWriteConfig);

router.put(['/config/:field.json', '/tanks/:tankId/config/:field.json'], requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const field = req.params.field;
  const updated = dbRepo.updateConfig({ [field]: req.body }, tankId);
  wsHub.broadcast('config', updated, tankId);
  wsHub.pushToDevice('config', updated, tankId);
  res.json(req.body);
});

router.get(['/ota_status.json', '/tanks/:tankId/ota_status.json'], requireAuth, (req, res) => {
  res.json(dbRepo.getOtaStatus(resolveTankId(req)));
});

router.put(['/ota_status.json', '/tanks/:tankId/ota_status.json'], requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const { status = 0, progress = 0 } = req.body || {};
  dbRepo.updateConfig({ otaStatus: status, otaProgress: progress }, tankId);
  const ota = dbRepo.getOtaStatus(tankId);
  wsHub.broadcast('ota_status', ota, tankId);
  res.json(ota);
});

router.get(['/History.json', '/tanks/:tankId/History.json'], requireAuth, (req, res) => {
  const rows = dbRepo.queryHistory({ tankId: resolveTankId(req), limit: 3000 });
  const mapOut = {};
  rows.forEach((r, idx) => {
    mapOut[r.key || `rec_${r.ts}_${idx}`] = r;
  });
  res.json(mapOut);
});

router.put(['/History/:recKey.json', '/tanks/:tankId/History/:recKey.json'], requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const b = req.body || {};
  dbRepo.insertHistoryRecord({
    recordKey: req.params.recKey,
    ts: b.ts || Math.floor(Date.now() / 1000),
    t: b.t,
    tds: b.tds ?? 0,
    turb: b.turb ?? 0,
    pump: Boolean(b.pump),
    light: Boolean(b.light),
    offline: Boolean(b.offline),
    source: 'esp32_direct'
  }, tankId);
  wsHub.broadcast('history_append', b, tankId);
  res.json(b);
});

router.post(['/History.json', '/tanks/:tankId/History.json'], requireAuth, (req, res) => {
  const tankId = resolveTankId(req);
  const b = req.body || {};
  const name = `push_${Date.now()}`;
  dbRepo.insertHistoryRecord({
    recordKey: name,
    ts: b.ts || Math.floor(Date.now() / 1000),
    t: b.t,
    tds: b.tds ?? 0,
    turb: b.turb ?? 0,
    pump: Boolean(b.pump),
    light: Boolean(b.light),
    offline: Boolean(b.offline),
    source: 'esp32_direct'
  }, tankId);
  wsHub.broadcast('history_append', b, tankId);
  res.json({ name });
});

module.exports = router;
