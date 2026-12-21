// src/server.js
// Khởi chạy BECA Self-Hosted IoT Server v5.0
// (HTTP + Express + WebSocket 2 chiều + SQLite WAL + Bảo mật API Key + Tự động mở đường hầm Ngrok)

const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const cors = require('cors');

const config = require('./config');
const dbRepo = require('./db');
const wsHub = require('./wsHub');
const firebaseBridge = require('./firebaseBridge');
const apiRoutes = require('./routes/api');

const app = express();

app.use(cors({
  origin: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'X-BECA-KEY', 'X-API-KEY', 'ngrok-skip-browser-warning']
}));
app.use(express.json({ strict: false, limit: '2mb' }));

// 1. Phục vụ giao diện Quản trị Server & Kiểm tra CSDL SQLite tại /
app.use(express.static(path.join(__dirname, '..', 'public')));

// 2. Phục vụ luôn Web BECA Console v5.0 tại /dashboard
if (fs.existsSync(config.dashboardStaticDir)) {
  app.use('/dashboard', express.static(config.dashboardStaticDir));
}

// 3. Gắn toàn bộ REST API bảo mật
app.use('/', apiRoutes);

const server = http.createServer(app);
const wss = wsHub.attachWebSocketServer(server);
let ngrokListener = null;

function handleListenError(err) {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`\n[!] Cổng ${config.port} đang có một phiên BECA Server chạy sẵn rồi!`);
    console.error(`    -> Bạn có thể mở ngay trình duyệt tại: http://localhost:${config.port}`);
    console.error(`    -> Nếu muốn khởi động lại, hãy tắt cửa sổ Server cũ trước.\n`);
    process.exit(0);
  }
}
server.on('error', handleListenError);
if (wss) wss.on('error', handleListenError);

function getLanIPv4List() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

async function startNgrokTunnel() {
  if (!config.ngrokEnabled || !config.ngrokAuthtoken) {
    return null;
  }
  try {
    const ngrok = require('@ngrok/ngrok');
    const opts = {
      addr: config.port,
      authtoken: config.ngrokAuthtoken
    };
    if (config.ngrokDomain) {
      opts.domain = config.ngrokDomain;
    }
    ngrokListener = await ngrok.forward(opts);
    const publicUrl = ngrokListener.url();
    global.__BECA_NGROK_URL = publicUrl;
    dbRepo.addEvent({
      device: 'Ngrok Tunnel',
      eventType: 'System',
      description: `Đã mở đường hầm công cộng HTTPS/WSS tại ${publicUrl}`,
      severity: 'info'
    });
    return publicUrl;
  } catch (err) {
    console.error(`[Ngrok] Không thể mở đường hầm Ngrok: ${err.message}`);
    return null;
  }
}

server.listen(config.port, '0.0.0.0', async () => {
  const lanIps = getLanIPv4List();
  dbRepo.addEvent({
    device: 'BECA Server',
    eventType: 'System',
    description: `Khởi động máy chủ SQLite + WebSocket bảo mật trên cổng ${config.port}.`,
    severity: 'info'
  });

  if (config.firebaseAutoSync) {
    firebaseBridge.start();
  }

  const publicUrl = await startNgrokTunnel();

  console.log('====================================================================');
  console.log(' BECA SELF-HOSTED IOT SERVER v5.0 (WEBSOCKET 2 CHIỀU + NGROK)');
  console.log('====================================================================');
  console.log(` -> Trang Quản trị Server (Local)   : http://localhost:${config.port}`);
  console.log(` -> Web BECA Console (Local)        : http://localhost:${config.port}/dashboard`);
  if (lanIps.length > 0) {
    console.log(` -> Địa chỉ mạng LAN                : http://${lanIps[0]}:${config.port}`);
  }
  if (publicUrl) {
    console.log('--------------------------------------------------------------------');
    console.log(` -> LINK INTERNET CÔNG CỘNG (4G)    : ${publicUrl}`);
    console.log(` -> Web BECA Console (Mọi Wi-Fi/4G) : ${publicUrl}/dashboard`);
    console.log(` -> WebSocket ESP32 (SSL)           : ${publicUrl.replace(/^https/i, 'wss')}/ws?role=device`);
  }
  console.log('--------------------------------------------------------------------');
  console.log(` -> Khóa bảo mật Web/App            : ${config.apiSecretToken ? 'ĐÃ BẬT (API_SECRET_TOKEN)' : 'CHƯA BẬT'}`);
  console.log(` -> Khóa thiết bị ESP32             : ${config.deviceKey ? 'ĐÃ BẬT (DEVICE_KEY)' : 'CHƯA BẬT'}`);
  console.log(` -> Tệp cơ sở dữ liệu SQLite        : ${config.dbFilePath}`);
  console.log(` -> Đồng bộ Firebase tự động        : ${config.firebaseAutoSync ? 'BẬT' : 'TẮT (Chế độ Server độc lập)'}`);
  console.log('====================================================================');
});

async function shutdown() {
  if (ngrokListener) {
    try { await ngrokListener.close(); } catch (_) {}
  }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
