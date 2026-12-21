/*
  ================================================================
  BỂ CÁ IoT v5.0.0 — WEBSOCKET SSL 2 CHIỀU TRỰC TIẾP VỀ BECA SERVER
  ================================================================

  NÂNG CẤP CHÍNH SO VỚI v4.0.3:
    1. Kết nối trực tiếp về BECA Server trên Laptop qua đường hầm Ngrok
       bằng 1 kết nối WebSocket bảo mật duy nhất (wss://.../ws?role=device).
    2. Tiết kiệm tối đa hạn mức Ngrok: ~1 request/ngày thay vì ~69.000 request/ngày.
    3. Phản hồi lệnh bật/tắt máy bơm & đèn tức thì (< 1 giây) + gửi gói ACK xác nhận thật.
    4. Server tự động ghi lịch sử vào SQLite mỗi 10 giây; khi mất mạng ESP32 lưu
       bộ đệm RAM 120 mẫu và tự động đồng bộ bù qua WebSocket khi có mạng lại.
    5. Đã gỡ bỏ hoàn toàn module Telegram.

  THƯ VIỆN CẦN CÀI TRONG ARDUINO IDE (Library Manager):
    - WebSockets (by Markus Sattler)  <-- MỚI CẦN CÀI THÊM
    - WiFiManager (by tzapu)
    - ArduinoJson (by Benoit Blanchon)
    - LiquidCrystal I2C (by Frank de Brabander)
*/

#include <WiFi.h>
#include <WiFiManager.h>
#include <WiFiClientSecure.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <HTTPUpdate.h>

// ╔═════════════════════════════════════════════════════════════╗
// ║   PHẦN 1: CẤU HÌNH KẾT NỐI BECA SERVER & CHÂN GPIO         ║
// ╚═════════════════════════════════════════════════════════════╝

// Tên miền cố định Ngrok trỏ thẳng về BECA Server trên Laptop (KHÔNG có https://)
#define BECA_WS_HOST    "botany-talisman-frugally.ngrok-free.dev"
#define BECA_WS_PORT    443
#define BECA_DEVICE_KEY "beca_esp32_k9x4m2"
#define BECA_TANK_ID    "default"

// Phiên bản firmware
String currentVersion = "6.0.0";

// Phân công chân GPIO (giữ nguyên phần cứng v4.0.3)
#define PIN_TDS    34
#define PIN_TURB   35
#define PIN_PUMP   25
#define PIN_LIGHT  26
#define I2C_SDA    21
#define I2C_SCL    22

// Chu kỳ thực thi non-blocking (ms)
#define READ_SENSOR_MS     500     // Đọc cảm biến & cập nhật LCD/Relay nhanh: 0.5 giây
#define SEND_REALTIME_MS  2000     // Gửi telemetry định kỳ qua WebSocket: 2 giây
#define MIN_PUSH_GAP_MS    500     // Cho phép gửi tức thì khi số liệu nhảy đột ngột (cách nhau >= 0.5s)
#define OFFLINE_LOG_MS   10000     // Khi mất kết nối: lưu vào RAM buffer mỗi 10 giây
#define WS_PING_MS       25000     // Gửi ping giữ kết nối mỗi 25 giây
#define WIFI_CHECK_MS    30000     // Kiểm tra WiFi mỗi 30 giây
#define ADC_N               32     // Số mẫu ADC lấy trung bình (32 mẫu ~ 8ms, vẫn chống nhiễu tốt)
#define EMA_ALPHA         0.50f    // Độ nhạy lọc EMA (0.5 giúp phản ứng nhanh ~1-2 giây thay vì 15 giây)
#define TDS_K_FACTOR      1.00f    // Hệ số hiệu chuẩn TDS (chỉnh nếu đối chiếu với bút đo chuẩn)

// Bộ đệm Offline Circular (120 mẫu ~ 20 phút dữ liệu khi mất mạng)
#define OFFLINE_BUFFER_SIZE 120

struct SensorRecord {
  float         tds;
  float         turb;
  bool          pump;
  bool          light;
  unsigned long ts;
  char          t[10];
};

SensorRecord offlineBuffer[OFFLINE_BUFFER_SIZE];
int  bufferHead  = 0;
int  bufferCount = 0;
bool wasOffline  = false;

// Đối tượng WebSocket & LCD
WebSocketsClient webSocket;
bool wsConnected = false;

LiquidCrystal_I2C lcd(0x27, 16, 2);
bool lcdOk = false;

// Trạng thái cấu hình & điều khiển
float tdsTh     = 500.0f;
float turbTh    =  50.0f;
int   ctrlMode  = 0;       // 0=Auto, 1=ON, 2=OFF
int   lightMode = 0;       // 0=Lịch, 1=ON, 2=OFF
int   onHour    = 7;
int   offHour   = 22;
bool  pump      = false;
bool  light     = false;
bool  notifMuted = false;

// Cảnh báo ngưỡng (cooldown 60s)
bool alTDS  = false;
bool alTurb = false;
unsigned long tAlTDS  = 0;
unsigned long tAlTurb = 0;
#define ALERT_COOLDOWN_MS (60UL * 1000UL)

// OTA pending (thực thi ngoài callback WebSocket để tránh block)
String pendingOtaUrl = "";
String pendingOtaVer = "";

// Timers non-blocking
unsigned long lastReadSens = 0;
unsigned long lastSendRT   = 0;
unsigned long lastOffLog   = 0;
unsigned long lastWsPing   = 0;
unsigned long lastWifiChk  = 0;
unsigned long lastFlushBuf = 0;

// Cảm biến đã lọc EMA & theo dõi biến thiên để gửi tức thì
float lastTDS      = 0;
float lastTurb     = 0;
float lastSentTDS  = -999;
float lastSentTurb = -999;
int   lastRawTDS   = 0;
int   lastMvTDS    = 0;
int   lastRawTurb  = 0;
int   lastMvTurb   = 0;
bool  firstSensorRead = true;


// ╔═════════════════════════════════════════════════════════════╗
// ║   PHẦN 2: TIỆN ÍCH THỜI GIAN & ĐỌC CẢM BIẾN ADC + EMA      ║
// ╚═════════════════════════════════════════════════════════════╝

const char* timeStr() {
  static char buf[12];
  struct tm t;
  if (!getLocalTime(&t)) return "--:--:--";
  snprintf(buf, sizeof(buf), "%02d:%02d:%02d", t.tm_hour, t.tm_min, t.tm_sec);
  return buf;
}

unsigned long getTS() {
  time_t now;
  time(&now);
  return (unsigned long)now;
}

bool lightSched() {
  struct tm t;
  if (!getLocalTime(&t)) return false;
  return (t.tm_hour >= onHour && t.tm_hour < offHour);
}

int adcAvg(int pin) {
  long sum = 0;
  for (int i = 0; i < ADC_N; i++) {
    sum += analogRead(pin);
    delayMicroseconds(250);
  }
  return (int)(sum / ADC_N);
}

int adcAvgMilliVolts(int pin) {
  long sum = 0;
  for (int i = 0; i < ADC_N; i++) {
    sum += analogReadMilliVolts(pin);
    delayMicroseconds(250);
  }
  return (int)(sum / ADC_N);
}


float toTDSFromMilliVolts(int mv) {
  if (mv <= 5) return 0.0f; 
  float v = mv / 1000.0f;
  float tds = (133.42f * v * v * v - 255.86f * v * v + 857.39f * v) * 0.5f * TDS_K_FACTOR;
  return max(0.0f, tds);
}

float toTurb(int raw) {
  return constrain(100.0f - (raw / 4095.0f) * 100.0f, 0.0f, 100.0f);
}

void readSensors() {
  lastRawTDS  = adcAvg(PIN_TDS);
  lastMvTDS   = adcAvgMilliVolts(PIN_TDS);
  lastRawTurb = adcAvg(PIN_TURB);
  lastMvTurb  = adcAvgMilliVolts(PIN_TURB);

  float currentTDS  = toTDSFromMilliVolts(lastMvTDS);
  float currentTurb = toTurb(lastRawTurb);

  if (firstSensorRead) {
    lastTDS  = currentTDS;
    lastTurb = currentTurb;
    firstSensorRead = false;
  } else {
    lastTDS  = (1.0f - EMA_ALPHA) * lastTDS  + EMA_ALPHA * currentTDS;
    lastTurb = (1.0f - EMA_ALPHA) * lastTurb + EMA_ALPHA * currentTurb;
  }
}

void updatePump(float tds, float turb) {
  if      (ctrlMode == 1) pump = true;
  else if (ctrlMode == 2) pump = false;
  else                    pump = (tds > tdsTh || turb > turbTh);
  digitalWrite(PIN_PUMP, pump);
}

void updateLight() {
  if      (lightMode == 1) light = true;
  else if (lightMode == 2) light = false;
  else                     light = lightSched();
  digitalWrite(PIN_LIGHT, light);
}


// ╔═════════════════════════════════════════════════════════════╗
// ║   PHẦN 3: LCD I2C 16x2 & BUFFER OFFLINE                    ║
// ╚═════════════════════════════════════════════════════════════╝

void lcdInit() {
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.beginTransmission(0x27);
  lcdOk = (Wire.endTransmission() == 0);
  if (lcdOk) {
    lcd.init();
    lcd.backlight();
    lcd.print("Be Ca IoT v" + currentVersion);
    lcd.setCursor(0, 1);
    lcd.print("Ket noi WiFi...");
  }
}

void showLCD(float tds, float turb) {
  if (!lcdOk) return;
  char row0[17], row1[17];
  snprintf(row0, sizeof(row0), "TDS:%-4d Tu:%-3d%%", (int)tds, (int)turb);

  const char* netSt = wsConnected ? "WS" : (WiFi.status() == WL_CONNECTED ? "WF" : "--");
  snprintf(row1, sizeof(row1), "B:%-3s L:%-3s %s",
           pump ? "ON" : "OFF",
           light ? "ON" : "OFF",
           netSt);

  lcd.setCursor(0, 0); lcd.print(row0);
  lcd.setCursor(0, 1); lcd.print(row1);
}

void bufferSave(float tds, float turb) {
  if (bufferCount < OFFLINE_BUFFER_SIZE) bufferCount++;
  SensorRecord& r = offlineBuffer[bufferHead];
  r.tds   = tds;
  r.turb  = turb;
  r.pump  = pump;
  r.light = light;
  r.ts    = getTS();
  strncpy(r.t, timeStr(), sizeof(r.t) - 1);
  r.t[sizeof(r.t) - 1] = '\0';
  bufferHead = (bufferHead + 1) % OFFLINE_BUFFER_SIZE;
}

void bufferFlushOverWS() {
  if (bufferCount == 0 || !wsConnected) return;
  int oldest = (bufferHead - bufferCount + OFFLINE_BUFFER_SIZE) % OFFLINE_BUFFER_SIZE;
  SensorRecord& r = offlineBuffer[oldest];

  char json[220];
  snprintf(json, sizeof(json),
    "{\"type\":\"history\",\"tds\":%.1f,\"turb\":%.1f,\"pump\":%s,\"light\":%s,"
    "\"ts\":%lu,\"t\":\"%s\",\"offline\":true}",
    r.tds, r.turb,
    r.pump ? "true" : "false",
    r.light ? "true" : "false",
    r.ts, r.t);

  if (webSocket.sendTXT(json)) {
    bufferCount--;
    Serial.printf("[Buffer] Da dong bo bu ts=%lu, con lai: %d\n", r.ts, bufferCount);
  }
}


// ╔═════════════════════════════════════════════════════════════╗
// ║   PHẦN 4: WEBSOCKET SSL 2 CHIỀU VỚI BECA SERVER            ║
// ╚═════════════════════════════════════════════════════════════╝

void sendAck() {
  if (!wsConnected) return;
  char json[180];
  snprintf(json, sizeof(json),
    "{\"type\":\"ack\",\"PumpStatus\":%s,\"LightStatus\":%s,\"ControlMode\":%d,\"LightMode\":%d}",
    pump ? "true" : "false",
    light ? "true" : "false",
    ctrlMode, lightMode);
  webSocket.sendTXT(json);
}

void sendTelemetry(float tds, float turb) {
  if (!wsConnected) return;
  char json[240];
  snprintf(json, sizeof(json),
    "{\"type\":\"telemetry\",\"TDS\":%.1f,\"Turbidity\":%.1f,"
    "\"PumpStatus\":%s,\"LightStatus\":%s,\"ControlMode\":%d,\"LightMode\":%d,"
    "\"sensorOk\":true,\"Timestamp\":%lu}",
    tds, turb,
    pump ? "true" : "false",
    light ? "true" : "false",
    ctrlMode, lightMode, getTS());
  webSocket.sendTXT(json);
}

void sendAlertOverWS(const char* title, const char* severity) {
  if (!wsConnected || notifMuted) return;
  StaticJsonDocument<256> doc;
  doc["type"] = "alert";
  doc["device"] = "ESP32 Controller";
  doc["eventType"] = "Sensor Warning";
  doc["severity"] = severity;
  doc["message"] = title;
  String out;
  serializeJson(doc, out);
  webSocket.sendTXT(out);
}

void checkAlerts(float tds, float turb) {
  unsigned long now = millis();
  if (tds > tdsTh) {
    if (!alTDS || (now - tAlTDS >= ALERT_COOLDOWN_MS)) {
      alTDS = true; tAlTDS = now;
      char msg[120];
      snprintf(msg, sizeof(msg), "Canh bao TDS vuot nguong: %.0f ppm (nguong %.0f ppm)", tds, tdsTh);
      sendAlertOverWS(msg, "warning");
    }
  } else {
    alTDS = false;
  }

  if (turb > turbTh) {
    if (!alTurb || (now - tAlTurb >= ALERT_COOLDOWN_MS)) {
      alTurb = true; tAlTurb = now;
      char msg[120];
      snprintf(msg, sizeof(msg), "Canh bao Do duc vuot nguong: %.0f%% (nguong %.0f%%)", turb, turbTh);
      sendAlertOverWS(msg, "warning");
    }
  } else {
    alTurb = false;
  }
}

void handleIncomingServerMessage(const char* payload) {
  StaticJsonDocument<1024> doc;
  if (deserializeJson(doc, payload)) return;

  const char* evt = doc["event"] | "";
  if (strcmp(evt, "config") == 0) {
    JsonObject cfg = doc["data"];
    if (cfg.isNull()) return;

    ctrlMode   = cfg["ControlMode"]  | ctrlMode;
    lightMode  = cfg["LightMode"]    | lightMode;
    onHour     = cfg["onHour"]       | onHour;
    offHour    = cfg["offHour"]      | offHour;
    tdsTh      = cfg["tdsTh"]        | tdsTh;
    turbTh     = cfg["turbTh"]       | turbTh;
    if (cfg.containsKey("notifMuted")) notifMuted = cfg["notifMuted"].as<bool>();

    // Thực thi điều khiển relay ngay lập tức (< 1 giây) và gửi ACK xác nhận
    updatePump(lastTDS, lastTurb);
    updateLight();
    showLCD(lastTDS, lastTurb);
    sendAck();

    Serial.printf("[WS Config] Mode=%d LightMode=%d TDS_TH=%.0f TURB_TH=%.0f\n",
                  ctrlMode, lightMode, tdsTh, turbTh);

    // Kiểm tra yêu cầu cập nhật Firmware OTA
    if (cfg.containsKey("otaUrl") && cfg.containsKey("otaVersion")) {
      String otaVer = cfg["otaVersion"].as<String>();
      String otaUrl = cfg["otaUrl"].as<String>();
      if (otaVer.length() > 0 && otaVer != currentVersion && otaUrl.startsWith("https://")) {
        pendingOtaUrl = otaUrl;
        pendingOtaVer = otaVer;
      }
    }
  } else if (strcmp(evt, "auth_error") == 0) {
    Serial.println(F("[WS] LOI XAC THUC: Kiem tra lai BECA_DEVICE_KEY!"));
  }
}

void webSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      wsConnected = true;
      Serial.printf("[WS] Da ket noi bao mat toi %s!\n", BECA_WS_HOST);
      sendTelemetry(lastTDS, lastTurb);
      break;

    case WStype_DISCONNECTED:
      wsConnected = false;
      Serial.println(F("[WS] Mat ket noi Server. Se tu dong ket noi lai sau 5 giay..."));
      break;

    case WStype_TEXT:
      handleIncomingServerMessage((const char*)payload);
      break;

    default:
      break;
  }
}

void initWebSocket() {
  String path = String("/ws?role=device&tankId=") + BECA_TANK_ID + "&key=" + BECA_DEVICE_KEY;
  webSocket.beginSSL(BECA_WS_HOST, BECA_WS_PORT, path.c_str());
  webSocket.setExtraHeaders("ngrok-skip-browser-warning: true");
  webSocket.onEvent(webSocketEvent);
  webSocket.setReconnectInterval(5000);
  webSocket.enableHeartbeat(20000, 5000, 2);
}


// ╔═════════════════════════════════════════════════════════════╗
// ║   PHẦN 5: CẬP NHẬT FIRMWARE OTA QUA HTTPS (GITHUB)         ║
// ╚═════════════════════════════════════════════════════════════╝

void sendOtaStatus(int status, int progress) {
  if (!wsConnected) return;
  char json[120];
  snprintf(json, sizeof(json),
    "{\"type\":\"ota_status\",\"status\":%d,\"progress\":%d,\"version\":\"%s\"}",
    status, progress, currentVersion.c_str());
  webSocket.sendTXT(json);
  webSocket.loop();
}

void performOTA(const String& url) {
  Serial.println("[OTA] Bat dau tai firmware tu: " + url);
  if (lcdOk) { lcd.clear(); lcd.print("Dang cap nhat..."); }
  sendOtaStatus(2, 0);

  WiFiClientSecure client;
  client.setInsecure();
  httpUpdate.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);

  httpUpdate.onProgress([](int cur, int total) {
    if (total <= 0) return;
    int percent = (cur * 100) / total;
    static int lastPct = -1;
    if (percent - lastPct >= 10 || percent == 100) {
      lastPct = percent;
      sendOtaStatus(2, percent);
      if (lcdOk) {
        lcd.setCursor(0, 1);
        lcd.printf("Tien trinh: %3d%%", percent);
      }
    }
  });

  t_httpUpdate_return ret = httpUpdate.update(client, url);
  if (ret == HTTP_UPDATE_FAILED) {
    Serial.printf("[OTA] That bai: %s\n", httpUpdate.getLastErrorString().c_str());
    sendOtaStatus(-1, 0);
    if (lcdOk) { lcd.clear(); lcd.print("Loi OTA Update!"); delay(2000); }
  } else if (ret == HTTP_UPDATE_OK) {
    sendOtaStatus(3, 100);
  }
}


// ╔═════════════════════════════════════════════════════════════╗
// ║   PHẦN 6: WIFI WATCHDOG, SETUP() & LOOP()                   ║
// ╚═════════════════════════════════════════════════════════════╝

void wifiCheck() {
  if (millis() - lastWifiChk < WIFI_CHECK_MS) return;
  lastWifiChk = millis();
  if (WiFi.status() != WL_CONNECTED) {
    wasOffline = true;
    WiFi.reconnect();
    Serial.println(F("[WiFi] Mat mang, dang thu ket noi lai..."));
  } else if (wasOffline) {
    wasOffline = false;
    Serial.println(F("[WiFi] Da co mang tro lai!"));
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_PUMP, OUTPUT);
  pinMode(PIN_LIGHT, OUTPUT);
  digitalWrite(PIN_PUMP, LOW);
  digitalWrite(PIN_LIGHT, LOW);

  pinMode(PIN_TDS, INPUT);
  pinMode(PIN_TURB, INPUT);
  analogReadResolution(12);
  analogSetPinAttenuation(PIN_TDS, ADC_11db);
  analogSetPinAttenuation(PIN_TURB, ADC_11db);
  lcdInit();

  WiFiManager wm;
  wm.setConfigPortalTimeout(180);
  if (!wm.autoConnect("BeCa_IoT_Setup")) {
    Serial.println(F("[WiFi] Khong ket noi duoc -> Chay che do Offline tai cho"));
    wasOffline = true;
  } else {
    Serial.println("[WiFi] Da ket noi! IP: " + WiFi.localIP().toString());
    configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
    struct tm t;
    int attempt = 0;
    while (!getLocalTime(&t) && attempt++ < 10) delay(300);
  }

  readSensors();
  initWebSocket();

  if (lcdOk) {
    lcd.clear();
    lcd.print("BECA v" + currentVersion);
    lcd.setCursor(0, 1);
    lcd.print("San sang!");
    delay(2000);
  }
}

void loop() {
  webSocket.loop();
  wifiCheck();

  // Thực thi OTA nếu có yêu cầu mới từ Server
  if (pendingOtaUrl.length() > 0) {
    String urlToRun = pendingOtaUrl;
    pendingOtaUrl = "";
    pendingOtaVer = "";
    performOTA(urlToRun);
  }

  unsigned long now = millis();

  // Giữ kết nối WebSocket sống ổn định qua Ngrok
  if (wsConnected && (now - lastWsPing >= WS_PING_MS)) {
    lastWsPing = now;
    webSocket.sendTXT("{\"type\":\"ping\"}");
  }

  // Đồng bộ bù dữ liệu offline khi kết nối WebSocket phục hồi
  if (wsConnected && bufferCount > 0 && (now - lastFlushBuf >= 400)) {
    lastFlushBuf = now;
    bufferFlushOverWS();
  }

  // ① Đọc cảm biến + cập nhật Relay/LCD nhanh mỗi 0.5 giây
  if (now - lastReadSens >= READ_SENSOR_MS) {
    lastReadSens = now;
    readSensors();
    updatePump(lastTDS, lastTurb);
    updateLight();
    showLCD(lastTDS, lastTurb);
  }

  // ② Gửi dữ liệu qua WebSocket mỗi 2 giây HOẶC gửi tức thì khi cảm biến thay đổi mạnh
  bool suddenChange = (fabs(lastTDS - lastSentTDS) >= 15.0f) || (fabs(lastTurb - lastSentTurb) >= 3.0f);
  bool shouldSend = (now - lastSendRT >= SEND_REALTIME_MS) ||
                    (suddenChange && (now - lastSendRT >= MIN_PUSH_GAP_MS));

  if (!shouldSend) return;
  lastSendRT = now;

  // In log chẩn đoán ADC (mV + raw) lên Serial Monitor để dễ kiểm tra dây cảm biến
  Serial.printf("[Sensor] TDS raw=%d (%dmV) -> %.1f ppm | Turb raw=%d (%dmV) -> %.1f%%\n",
                lastRawTDS, lastMvTDS, lastTDS, lastRawTurb, lastMvTurb, lastTurb);

  if (wsConnected) {
    sendTelemetry(lastTDS, lastTurb);
    lastSentTDS  = lastTDS;
    lastSentTurb = lastTurb;
    checkAlerts(lastTDS, lastTurb);
  } else if (now - lastOffLog >= OFFLINE_LOG_MS) {
    lastOffLog = now;
    bufferSave(lastTDS, lastTurb);
  }
}

