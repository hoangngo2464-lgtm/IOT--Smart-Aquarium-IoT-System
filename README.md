# BECA Smart Aquarium IoT System (v5.0)

**Hệ thống IoT Giám sát Chất lượng nước & Điều khiển Bể cá thông minh sử dụng ESP32**  
Kiến trúc **Self-Hosted Server** (Node.js + Express + WebSocket SSL 2 chiều + SQLite WAL) kết hợp **Web Dashboard**, **Ứng dụng Di động Flutter** và **Cập nhật Firmware từ xa (OTA qua GitHub)**.

---

## 1. Kiến trúc Tổng thể Hệ thống

```mermaid
flowchart LR
    subgraph HW["Bể cá (ESP32 Firmware v5.0.0)"]
        ESP["ESP32 Dev Module\n- TDS (GPIO 34) & Độ đục (GPIO 35)\n- Relay Bơm (GPIO 25), Đèn (GPIO 26)\n- LCD 16x2 I2C (GPIO 21 / 22)"]
    end

    subgraph NET["Internet"]
        NGROK["Ngrok SSL Tunnel\n(HTTPS / WSS 443)"]
        GH["GitHub Raw CDN\n(Lưu tệp .bin cho OTA)"]
    end

    subgraph SRV_BOX["BECA Self-Hosted Server (Node.js :4000)"]
        SRV["Express + WebSocket Hub + Auth"]
        DB[("SQLite 3 (WAL Mode)\ndata/beca.db")]
        WEB["Web Console (/dashboard)"]
        SRV <--> DB
        SRV --- WEB
    end

    subgraph CLIENT["Người dùng"]
        APP["Mobile App (Flutter) & Trình duyệt Web"]
    end

    ESP <== "WebSocket SSL 2 chiều\n(DEVICE_KEY)" ==> NGROK
    NGROK <== "Đường hầm TLS" ==> SRV
    APP <== "WSS / HTTPS\n(API_SECRET_TOKEN)" ==> NGROK
    ESP -. "Tải tệp .bin khi OTA" .-> GH
```

### Điểm nổi bật của phiên bản v5.0
- **Máy chủ tự lưu trữ độc lập:** `server/` tự lưu dữ liệu vào **SQLite (`data/beca.db`, chế độ WAL)** với 4 bảng quan hệ (`realtime_state`, `device_config`, `sensor_history`, `event_logs`) và phục vụ trực tiếp giao diện Web tại `/dashboard`.
- **WebSocket SSL 2 chiều (`wss://`):** ESP32 giữ 1 kết nối WebSocket duy nhất để gửi dữ liệu cảm biến mỗi 2 giây (hoặc gửi tức thì khi số liệu biến thiên mạnh) và nhận lệnh bật/tắt bơm, đèn với độ trễ dưới 1 giây.
- **Xử lý tín hiệu chính xác:** Đọc cảm biến mỗi `0.5 giây` (trung bình 32 mẫu ADC, lọc `EMA α = 0.5`), dùng `analogReadMilliVolts()` + `ADC_11db` cho cảm biến TDS.
- **Hoạt động tự chủ & Chống mất dữ liệu:** Khi mất kết nối mạng, ESP32 vẫn tự lọc nước/bật đèn theo ngưỡng và lưu tối đa **120 mẫu** vào bộ đệm vòng RAM, tự đồng bộ bù khi có mạng lại.
- **Phân tích AI thực tế:** Hỗ trợ **Groq** và **Google Gemini** trực tiếp trên Web/App, tự động dò mô hình khả dụng trên tài khoản Groq.

---

## 2. Cấu trúc Kho lưu trữ

```text
IOT--Smart-Aquarium-IoT-System/
├── firmware/
│   └── beca_5.0.0/
│       ├── beca_5.0.0.ino           # Mã nguồn Firmware ESP32 (WebSocket SSL + OTA)
│       └── beca_5.0.0.ino.bin       # Tệp nhị phân biên dịch sẵn cho OTA
├── server/
│   ├── START_BECA_SERVER.bat        # Tệp khởi chạy nhanh trên Windows
│   ├── package.json                 # Khai báo phụ thuộc (express, cors, ws, @ngrok/ngrok)
│   ├── .env.example                 # Mẫu cấu hình cổng, khóa bảo mật & Ngrok
│   ├── public/index.html            # Trang quản trị Server & kiểm tra CSDL SQLite
│   └── src/
│       ├── server.js                # Khởi chạy HTTP + WebSocket + Ngrok + Static Web
│       ├── config.js                # Đọc biến môi trường từ .env
│       ├── db.js                    # Khởi tạo SQLite WAL (4 bảng) & Prepared Statements
│       ├── wsHub.js                 # Trung tâm điều phối WebSocket 2 chiều
│       ├── firebaseBridge.js        # Cầu nối đồng bộ tùy chọn với Firebase
│       └── routes/api.js            # Hệ thống REST API bảo mật (/api/*)
├── iot-ai-dashboard/
│   ├── index.html                   # Giao diện Web BECA Console v5.0 (Light Mode SaaS)
│   ├── css/                         # Stylesheet (style.css, components.css, responsive.css)
│   └── js/                          # 12 module ES6 (data, dashboard, devices, ota, ai-monitoring...)
└── mobile-app/
    ├── pubspec.yaml                 # Khai báo thư viện Flutter
    ├── lib/                         # Mã nguồn Dart/Flutter (models, screens, services, widgets)
    └── android/                     # Cấu hình đóng gói Android
```

---

## 3. Sơ đồ Đấu nối Phần cứng (ESP32 Dev Module)

| Thiết bị / Cảm biến | Chân ESP32 | Ghi chú |
| :--- | :--- | :--- |
| Cảm biến **TDS** | `GPIO 34` (`ADC1_CH6`) | Đọc điện áp hiệu chuẩn `analogReadMilliVolts()` |
| Cảm biến **Độ đục (Turbidity)** | `GPIO 35` (`ADC1_CH7`) | Chuyển đổi sang `%` độ đục |
| **Relay Máy bơm lọc** | `GPIO 25` | `HIGH` = Bật bơm; hỗ trợ Auto / ON / OFF |
| **Relay Đèn thủy sinh** | `GPIO 26` | `HIGH` = Bật đèn; hỗ trợ Theo lịch / ON / OFF |
| **LCD 16×2 I2C (PCF8574)** | `GPIO 21` (SDA), `GPIO 22` (SCL) | Địa chỉ I2C `0x27` |

---

## 4. Hướng dẫn Cài đặt & Vận hành

### Bước 1: Khởi chạy BECA Server
1. Di chuyển vào thư mục `server/`:
   ```bash
   cd server
   npm install
   ```
2. Sao chép tệp `.env.example` thành `.env` và điền thông tin bảo mật của bạn:
   ```env
   PORT=4000
   DEVICE_KEY=your_esp32_device_key
   API_SECRET_TOKEN=your_admin_password
   NGROK_ENABLED=true
   NGROK_AUTHTOKEN=your_ngrok_authtoken
   NGROK_DOMAIN=your-domain.ngrok-free.dev
   ```
3. Khởi động Server (trên Windows có thể bấm đúp `START_BECA_SERVER.bat`):
   ```bash
   npm start
   ```
   - Trang quản trị Server & SQLite: `http://localhost:4000`
   - Web BECA Console: `http://localhost:4000/dashboard`

### Bước 2: Nạp Firmware lên ESP32 (`firmware/beca_5.0.0/beca_5.0.0.ino`)
1. Mở Arduino IDE → **Library Manager** → cài đặt các thư viện:
   - `WebSockets` (tác giả **Markus Sattler**)
   - `WiFiManager` (tác giả **tzapu**)
   - `ArduinoJson` (tác giả **Benoit Blanchon**)
   - `LiquidCrystal I2C` (tác giả **Frank de Brabander**)
2. Cập nhật `BECA_WS_HOST` và `BECA_DEVICE_KEY` trong `beca_5.0.0.ino` khớp với `.env`.
3. Chọn **Tools → Partition Scheme → `No FS 4MB (2MB APP x2)`** *(hoặc `Minimal SPIFFS 1.9MB APP with OTA`)* rồi bấm **Upload**.
4. Nếu chưa cấu hình Wi-Fi, kết nối điện thoại tới Wi-Fi **`BeCa_IoT_Setup`** để nhập thông tin Wi-Fi nhà.

### Bước 3: Chạy Ứng dụng Di động Flutter (`mobile-app/`)
```bash
cd mobile-app
flutter pub get
flutter analyze
flutter run
```
*(Để xuất file `.apk` cài đặt Android bằng `flutter build apk --release`, máy cần cài sẵn Java JDK 17 và Android SDK API 34).*

---

## 5. Quy trình Cập nhật Firmware từ xa (OTA qua GitHub)

1. Mở `firmware/beca_5.0.0/beca_5.0.0.ino`, tăng biến `currentVersion` (ví dụ từ `"5.0.0"` lên `"5.0.1"`).
2. Trong Arduino IDE chọn **Sketch → Export Compiled Binary** (`Ctrl + Alt + S`) để xuất tệp `.ino.bin`.
3. Tải tệp `.ino.bin` lên kho GitHub (Public), bấm **Raw** để lấy đường dẫn `https://raw.githubusercontent.com/.../beca_5.0.0.ino.bin`.
4. Trên Web Dashboard → vào mục **OTA Firmware** → nhập phiên bản mục tiêu (`5.0.1`) + dán đường dẫn **Raw** → bấm **Triển khai Firmware OTA lên ESP32**.
5. ESP32 tự tải tệp `.bin` qua HTTPS, báo tiến độ `%` lên LCD & Web, kiểm tra toàn vẹn và tự khởi động lại sang phiên bản mới.

---

## 6. Bảo mật khi đưa mã nguồn lên GitHub

Tệp `.gitignore` ở thư mục gốc đã tự động loại trừ các tệp nặng và nhạy cảm:
- `server/.env` (chứa mật khẩu quản trị, khóa thiết bị và Ngrok Authtoken)
- `server/node_modules/` và `server/data/*.db*`
- `mobile-app/build/`, `mobile-app/.dart_tool/`, `mobile-app/android/.gradle/`
- `firmware/**/build/`

