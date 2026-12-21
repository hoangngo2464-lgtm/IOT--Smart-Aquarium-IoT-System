// src/config.js
// Quản lý cấu hình tập trung cho BECA Self-Hosted IoT Server v5.0 (WebSocket + Ngrok + Security)

const path = require('node:path');
const fs = require('node:fs');

// Đọc file .env tự động (không cần cài thêm dotenv)
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

module.exports = {
  port: Number(process.env.PORT || 4000),
  dbFilePath: path.join(__dirname, '..', 'data', 'beca.db'),
  dashboardStaticDir: path.join(__dirname, '..', '..', 'iot-ai-dashboard'),
  firebaseDbUrl: (process.env.FIREBASE_DB_URL || 'https://beca3-43b1a-default-rtdb.firebaseio.com').replace(/\/$/, ''),
  firebaseAutoSync: (process.env.FIREBASE_AUTO_SYNC || 'false').toLowerCase() === 'true',
  firebaseSyncIntervalMs: Number(process.env.FIREBASE_SYNC_INTERVAL_MS || 4000),
  historySaveIntervalMs: Number(process.env.HISTORY_SAVE_INTERVAL_MS || 10000),

  // Bảo mật: mật khẩu cho Web/App và khóa riêng cho mạch ESP32
  apiSecretToken: process.env.API_SECRET_TOKEN || '',
  deviceKey: process.env.DEVICE_KEY || process.env.API_SECRET_TOKEN || '',

  // Đường hầm Ngrok tích hợp
  ngrokEnabled: (process.env.NGROK_ENABLED || 'false').toLowerCase() === 'true',
  ngrokAuthtoken: process.env.NGROK_AUTHTOKEN || '',
  ngrokDomain: process.env.NGROK_DOMAIN || ''
};
