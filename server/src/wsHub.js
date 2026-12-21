// src/wsHub.js
// Trung tâm WebSocket 2 chiều thời gian thực:
//   - Kênh Thiết bị (?role=device&key=DEVICE_KEY): nhận telemetry/ack/history từ ESP32, đẩy lệnh config/OTA tức thì (<1s)
//   - Kênh Người dùng (?role=client&key=API_SECRET_TOKEN): phát dữ liệu thời gian thực cho Web Dashboard & App Android

const { WebSocketServer } = require('ws');
const config = require('./config');
const dbRepo = require('./db');

let wss = null;

// Lưu kết nối ESP32 đang online theo tankId -> Set<WebSocket>
const deviceSockets = new Map();
// Lưu mốc thời gian ghi sensor_history gần nhất theo tankId để tự ghi mỗi 10s
const lastHistorySavedMs = new Map();

function extractToken(req, url) {
  const authHeader = req.headers['authorization'] || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  return (
    url.searchParams.get('key') ||
    url.searchParams.get('token') ||
    url.searchParams.get('auth') ||
    req.headers['x-beca-key'] ||
    req.headers['x-api-key'] ||
    bearer ||
    ''
  );
}

function isTokenAuthorized(token, role) {
  if (role === 'device') {
    if (!config.deviceKey && !config.apiSecretToken) return true;
    return token === config.deviceKey || (config.apiSecretToken && token === config.apiSecretToken);
  }
  if (!config.apiSecretToken) return true;
  return token === config.apiSecretToken;
}

function formatLocalTimeStr(epochSec) {
  const d = new Date((epochSec || Math.floor(Date.now() / 1000)) * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function attachWebSocketServer(httpServer) {
  wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const role = (url.searchParams.get('role') || 'client').toLowerCase() === 'device' ? 'device' : 'client';
    const tankId = url.searchParams.get('tankId') || 'default';
    const token = extractToken(req, url);

    if (!isTokenAuthorized(token, role)) {
      safeSend(socket, { event: 'auth_error', message: 'Sai khóa bảo mật (API Key / Device Key).' });
      socket.close(4001, 'Unauthorized');
      return;
    }

    socket.role = role;
    socket.tankId = tankId;
    socket.isAlive = true;
    socket.lastSeenMs = Date.now();

    socket.on('pong', () => {
      socket.isAlive = true;
      socket.lastSeenMs = Date.now();
    });

    if (role === 'device') {
      handleDeviceConnect(socket, tankId);
    } else {
      handleClientConnect(socket, tankId);
    }
  });

  // Kiểm tra nhịp tim (Heartbeat) mỗi 20s để phát hiện ESP32 rớt mạng tức thì
  const hbTimer = setInterval(() => {
    if (!wss) return;
    const now = Date.now();
    for (const socket of wss.clients) {
      if (socket.readyState !== 1) continue;
      if (now - (socket.lastSeenMs || 0) > 45000) {
        socket.terminate();
        continue;
      }
      try { socket.ping(); } catch (_) {}
    }
  }, 20000);
  hbTimer.unref();

  return wss;
}

/* ── KẾT NỐI THIẾT BỊ ESP32 (?role=device) ───────────────────────────────── */
function handleDeviceConnect(socket, tankId) {
  if (!deviceSockets.has(tankId)) deviceSockets.set(tankId, new Set());
  deviceSockets.get(tankId).add(socket);

  // Ghi nhận trạng thái ESP32 Online và gửi ngay cấu hình hiện tại xuống mạch
  const currentCfg = dbRepo.getConfig(tankId);
  safeSend(socket, { event: 'config', data: currentCfg });

  const ev = dbRepo.addEvent({
    tankId,
    device: 'ESP32 Controller',
    eventType: 'Device Connected',
    description: 'Mạch ESP32 đã kết nối trực tiếp qua WebSocket bảo mật.',
    severity: 'info'
  });
  broadcastClients('device_status', { online: true, ts: Date.now() }, tankId);
  broadcastClients('event', ev, tankId);

  socket.on('message', (raw) => {
    socket.isAlive = true;
    socket.lastSeenMs = Date.now();

    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    const type = String(msg.type || '').toLowerCase();

    if (type === 'ping') {
      safeSend(socket, { event: 'pong', ts: Math.floor(Date.now() / 1000) });
      return;
    }

    if (type === 'telemetry') {
      const nowSec = Math.floor(Date.now() / 1000);
      const ts = Number(msg.Timestamp ?? msg.ts ?? nowSec) || nowSec;
      const payload = {
        TDS: Number(msg.TDS ?? msg.tds ?? 0),
        Turbidity: Number(msg.Turbidity ?? msg.turb ?? 0),
        PumpStatus: Boolean(msg.PumpStatus ?? msg.pump),
        LightStatus: Boolean(msg.LightStatus ?? msg.light),
        ControlMode: Number(msg.ControlMode ?? msg.ctrlMode ?? 0),
        LightMode: Number(msg.LightMode ?? msg.lightMode ?? 0),
        sensorOk: msg.sensorOk !== undefined ? Boolean(msg.sensorOk) : true,
        offline: false,
        Timestamp: ts
      };

      const saved = dbRepo.saveRealtime(payload, tankId, true);
      broadcastClients('realtime', saved, tankId);

      // Server tự động lưu sensor_history mỗi 10s (ESP32 không cần gửi gói history riêng)
      const nowMs = Date.now();
      const prevSaved = lastHistorySavedMs.get(tankId) || 0;
      if (nowMs - prevSaved >= config.historySaveIntervalMs) {
        lastHistorySavedMs.set(tankId, nowMs);
        const recKey = `ws_${ts}`;
        const inserted = dbRepo.insertHistoryRecord({
          recordKey: recKey,
          ts,
          t: formatLocalTimeStr(ts),
          tds: payload.TDS,
          turb: payload.Turbidity,
          pump: payload.PumpStatus,
          light: payload.LightStatus,
          offline: false,
          source: 'esp32_ws'
        }, tankId);
        if (inserted) {
          broadcastClients('history_append', {
            key: recKey, ts, t: formatLocalTimeStr(ts),
            tds: payload.TDS, turb: payload.Turbidity,
            pump: payload.PumpStatus, light: payload.LightStatus,
            offline: false, source: 'esp32_ws'
          }, tankId);
        }
      }
      return;
    }

    if (type === 'ack') {
      const prev = dbRepo.getRealtime(tankId);
      const saved = dbRepo.saveRealtime({
        ...prev,
        PumpStatus: msg.PumpStatus !== undefined ? Boolean(msg.PumpStatus) : prev.PumpStatus,
        LightStatus: msg.LightStatus !== undefined ? Boolean(msg.LightStatus) : prev.LightStatus,
        ControlMode: msg.ControlMode !== undefined ? Number(msg.ControlMode) : prev.ControlMode,
        LightMode: msg.LightMode !== undefined ? Number(msg.LightMode) : prev.LightMode,
        offline: false,
        Timestamp: Math.floor(Date.now() / 1000)
      }, tankId, true);
      broadcastClients('realtime', saved, tankId);
      broadcastClients('ack', { ...msg, serverTs: Date.now() }, tankId);
      return;
    }

    if (type === 'history' || type === 'history_batch') {
      const items = Array.isArray(msg.entries) ? msg.entries : [msg];
      let added = 0;
      for (const b of items) {
        const ts = Number(b.ts ?? b.Timestamp ?? Math.floor(Date.now() / 1000));
        const ok = dbRepo.insertHistoryRecord({
          recordKey: b.key || `buf_${ts}_${added}`,
          ts,
          t: b.t || formatLocalTimeStr(ts),
          tds: Number(b.tds ?? b.TDS ?? 0),
          turb: Number(b.turb ?? b.Turbidity ?? 0),
          pump: Boolean(b.pump ?? b.PumpStatus),
          light: Boolean(b.light ?? b.LightStatus),
          offline: Boolean(b.offline),
          source: b.offline ? 'esp32_offline_buf' : 'esp32_ws'
        }, tankId);
        if (ok) added++;
      }
      if (added > 0) {
        broadcastClients('history_imported', { added }, tankId);
      }
      return;
    }

    if (type === 'ota_status') {
      const status = Number(msg.status ?? 0);
      const progress = Number(msg.progress ?? 0);
      const patch = { otaStatus: status, otaProgress: progress };
      if (msg.version) patch.otaVersion = String(msg.version);
      if (status === 3) patch.otaUrl = ''; // Xóa otaUrl khi cập nhật xong
      dbRepo.updateConfig(patch, tankId);
      broadcastClients('ota_status', dbRepo.getOtaStatus(tankId), tankId);
      return;
    }

    if (type === 'alert') {
      const evAlert = dbRepo.addEvent({
        tankId,
        device: msg.device || 'ESP32 Controller',
        eventType: msg.eventType || 'Sensor Warning',
        description: String(msg.message || msg.description || 'Cảnh báo từ mạch ESP32'),
        severity: msg.severity || 'warning'
      });
      broadcastClients('event', evAlert, tankId);
    }
  });

  socket.on('close', () => {
    const set = deviceSockets.get(tankId);
    if (set) {
      set.delete(socket);
      if (set.size === 0) {
        deviceSockets.delete(tankId);
        const prev = dbRepo.getRealtime(tankId);
        const saved = dbRepo.saveRealtime({ ...prev, offline: true }, tankId, true);
        const ev = dbRepo.addEvent({
          tankId,
          device: 'ESP32 Controller',
          eventType: 'Device Disconnected',
          description: 'Mạch ESP32 đã ngắt kết nối WebSocket.',
          severity: 'warning'
        });
        broadcastClients('realtime', saved, tankId);
        broadcastClients('device_status', { online: false, ts: Date.now() }, tankId);
        broadcastClients('event', ev, tankId);
      }
    }
  });
}

/* ── KẾT NỐI NGƯỜI DÙNG WEB / APP (?role=client) ─────────────────────────── */
function handleClientConnect(socket, tankId) {
  safeSend(socket, {
    event: 'init_snapshot',
    tankId,
    data: {
      realtime: dbRepo.getRealtime(tankId),
      config: dbRepo.getConfig(tankId),
      ota_status: dbRepo.getOtaStatus(tankId),
      stats: dbRepo.getStorageStats(tankId),
      esp32Online: isDeviceOnline(tankId)
    }
  });

  socket.on('message', (raw) => {
    socket.isAlive = true;
    socket.lastSeenMs = Date.now();
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ping') {
        safeSend(socket, { event: 'pong', ts: Date.now() });
      } else if (msg.type === 'subscribe_tank' && msg.tankId) {
        socket.tankId = String(msg.tankId);
      } else if (msg.type === 'set_config' && msg.data && typeof msg.data === 'object') {
        // Cho phép Web/App gửi lệnh điều khiển ngay qua WebSocket (0 tốn request HTTP)
        const updated = dbRepo.updateConfig(msg.data, socket.tankId);
        dbRepo.addEvent({
          tankId: socket.tankId,
          device: 'WebSocket Control',
          eventType: 'Control Action',
          description: `Cập nhật cấu hình thiết bị: ${JSON.stringify(msg.data)}`,
          severity: 'info'
        });
        broadcastClients('config', updated, socket.tankId);
        pushToDevice('config', updated, socket.tankId);
      }
    } catch (_) {}
  });
}

function safeSend(socket, payload) {
  if (socket && socket.readyState === 1) {
    socket.send(JSON.stringify(payload));
  }
}

function broadcastClients(event, data, tankId = 'default') {
  if (!wss) return;
  const packet = JSON.stringify({ event, tankId, data, serverTs: Date.now() });
  for (const client of wss.clients) {
    if (client.readyState === 1 && client.role === 'client' && (!client.tankId || client.tankId === tankId)) {
      client.send(packet);
    }
  }
}

// Giữ tên hàm broadcast() tương thích với các file cũ
function broadcast(event, data, tankId = 'default') {
  broadcastClients(event, data, tankId);
}

// Đẩy lệnh tức thì (<1s) từ Server xuống mạch ESP32 đang giữ kết nối WebSocket
function pushToDevice(event, data, tankId = 'default') {
  const set = deviceSockets.get(tankId);
  if (!set || set.size === 0) return false;
  const packet = JSON.stringify({ event, tankId, data, serverTs: Date.now() });
  let sent = false;
  for (const sock of set) {
    if (sock.readyState === 1) {
      sock.send(packet);
      sent = true;
    }
  }
  return sent;
}

function isDeviceOnline(tankId = 'default') {
  const set = deviceSockets.get(tankId);
  if (!set || set.size === 0) return false;
  for (const sock of set) {
    if (sock.readyState === 1) return true;
  }
  return false;
}

function getConnectedClientsCount() {
  if (!wss) return 0;
  let count = 0;
  for (const c of wss.clients) {
    if (c.readyState === 1 && c.role === 'client') count++;
  }
  return count;
}

function getConnectedDevicesCount() {
  let count = 0;
  for (const set of deviceSockets.values()) {
    for (const s of set) {
      if (s.readyState === 1) count++;
    }
  }
  return count;
}

module.exports = {
  attachWebSocketServer,
  broadcast,
  broadcastClients,
  pushToDevice,
  isDeviceOnline,
  getConnectedClientsCount,
  getConnectedDevicesCount
};
