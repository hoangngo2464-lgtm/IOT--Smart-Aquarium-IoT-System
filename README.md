# 🐠 BECA Smart Aquarium IoT System

Hệ thống giám sát chất lượng nước và điều khiển bể cá bằng **ESP32**, kèm máy chủ tự lưu trữ (Node.js + SQLite), Web Dashboard, ứng dụng Flutter và cập nhật firmware từ xa (OTA).

## Tính năng

- **Giám sát** TDS (ppm) và độ đục (%). ESP32 đọc cảm biến mỗi 0,5 giây, gửi dữ liệu mỗi 2 giây hoặc sớm hơn khi số liệu thay đổi mạnh.
- **Máy bơm lọc:** Tự động / Bật / Tắt. Ở chế độ tự động, bơm chạy khi TDS hoặc độ đục vượt ngưỡng.
- **Đèn:** Theo lịch / Bật / Tắt.
- **Cảnh báo** khi vượt ngưỡng, lặp lại tối đa mỗi 60 giây.
- **Mất kết nối:** ESP32 vẫn điều khiển tại chỗ, giữ tối đa 120 mẫu trong RAM (khoảng 20 phút) và gửi bù khi có mạng.
- **Lưu trữ** lịch sử và nhật ký vào SQLite, xuất CSV hoặc tải file database.
- **Phân tích AI** qua Groq hoặc Google Gemini (cần API key riêng).
- **OTA** qua đường dẫn HTTPS, ví dụ GitHub Raw.

## Kiến trúc

```mermaid
flowchart LR
    ESP["ESP32 + cảm biến + relay"] <-->|WSS| NG["Ngrok"]
    NG <--> SRV["BECA Server :4000"]
    SRV <--> DB[("SQLite")]
    APP["Web / App Flutter"] <-->|HTTPS, WSS| NG
    GH["GitHub Raw (.bin)"] -.->|OTA| ESP
```

Server có thể đồng bộ thêm với Firebase (mặc định tắt).

## Cấu trúc thư mục

| Thư mục / tệp | Nội dung |
| :--- | :--- |
| `firmware/beca_5.0.0/` | Mã nguồn ESP32 và file `.bin` (phiên bản trong code là `6.0.0`) |
| `server/` | Express, WebSocket, SQLite, trang quản trị |
| `iot-ai-dashboard/` | Web Dashboard (HTML, CSS, JavaScript) |
| `mobile-app/` | Ứng dụng Flutter |
| `SO_DO_KET_NOI_PHAN_CUNG_v5.jpg` | Sơ đồ đấu nối |

## Phần cứng

| Linh kiện | Chân ESP32 |
| :--- | :--- |
| Cảm biến TDS | GPIO 34 |
| Cảm biến độ đục | GPIO 35 |
| Relay máy bơm (kích mức HIGH) | GPIO 25 |
| Relay đèn (kích mức HIGH) | GPIO 26 |
| LCD 16x2 I2C, địa chỉ `0x27` | SDA 21, SCL 22 |

![Sơ đồ đấu nối](SO_DO_KET_NOI_PHAN_CUNG_v5.jpg)

## Cài đặt

### 1. Server

Cần **Node.js 22.13 trở lên** (dùng module `node:sqlite`).

```bash
cd server
npm install
```

Tạo file `server/.env`:

```env
PORT=4000
DEVICE_KEY=<khoa-ngau-nhien-cho-esp32>
API_SECRET_TOKEN=<mat-khau-cho-web-va-app>
NGROK_ENABLED=true
NGROK_AUTHTOKEN=<ngrok-authtoken>
NGROK_DOMAIN=<ten-mien>.ngrok-free.dev
FIREBASE_AUTO_SYNC=false
```

> Nếu để trống cả hai khóa, API không yêu cầu xác thực. Đừng làm vậy khi đã mở ra Internet.

```bash
npm start
```

- Trang quản trị: `http://localhost:4000`
- Web Dashboard: `http://localhost:4000/dashboard`

Trên Windows có thể chạy `START_BECA_SERVER.bat`.

### 2. Firmware ESP32

1. Trong Arduino IDE, cài board ESP32 và các thư viện: `WebSockets` (Markus Sattler), `WiFiManager` (tzapu), `ArduinoJson`, `LiquidCrystal I2C`.
2. Sửa `BECA_WS_HOST` (không có `https://`) và `BECA_DEVICE_KEY` cho khớp với `.env`.
3. Chọn Partition Scheme có hỗ trợ OTA, ví dụ `Minimal SPIFFS (1.9MB APP with OTA)`, rồi Upload.
4. Lần đầu, kết nối vào Wi-Fi `BeCa_IoT_Setup` để nhập mạng nhà.

File `.bin` có sẵn chứa cấu hình của tác giả, vì vậy hãy tự biên dịch cho thiết bị của bạn.

### 3. Trỏ Web và App về server của bạn

| Ứng dụng | Tệp cần sửa | Biến |
| :--- | :--- | :--- |
| Web | `iot-ai-dashboard/js/data.js` | `localServerUrl`, `localServerKey` |
| App | `mobile-app/lib/services/firebase_service.dart` | `serverHttpUrl`, `serverApiKey` |

Khóa ở đây phải trùng `API_SECRET_TOKEN`. Web có thể còn giữ cấu hình cũ trong `localStorage`, hãy xóa nếu thay đổi không có tác dụng.

### 4. Ứng dụng Flutter

```bash
cd mobile-app
flutter pub get
flutter run
# Xuất APK
flutter build apk --release
```

Bản release hiện ký bằng khóa debug, chỉ phù hợp để thử nghiệm.

## Cập nhật OTA

1. Tăng `currentVersion` trong file `.ino`.
2. **Sketch → Export Compiled Binary**.
3. Đưa file `.bin` lên một URL HTTPS công khai.
4. Trên Dashboard, mở mục OTA, nhập **đúng phiên bản vừa đặt** và URL, rồi triển khai.

Phiên bản nhập trên Dashboard phải trùng với `currentVersion` của file mới, nếu không thiết bị có thể cập nhật lặp lại.

Vì file `.bin` chứa khóa thiết bị, đừng công khai bản build dùng khóa thật.

## API chính

Gửi khóa qua header `X-BECA-KEY`.

| Phương thức | Đường dẫn | Chức năng |
| :--- | :--- | :--- |
| GET | `/api/health` | Trạng thái server (không cần khóa) |
| GET | `/api/realtime` | Số liệu hiện tại |
| GET, PATCH | `/api/config` | Đọc, sửa cấu hình và điều khiển |
| GET | `/api/history` | Lịch sử đo |
| GET | `/api/events` | Nhật ký sự kiện |
| GET | `/api/export/csv` | Xuất CSV |
| WS | `/ws?role=client` hoặc `device` | Dữ liệu thời gian thực |

## Hạn chế hiện tại

- Lịch đèn chỉ đúng khi giờ bật nhỏ hơn giờ tắt (không qua nửa đêm).
- Bơm tự động chưa có khoảng trễ (hysteresis), relay có thể bật tắt liên tục khi số đo dao động quanh ngưỡng.
- OTA không kiểm tra chứng chỉ TLS (`setInsecure`).
- Cảm biến cần được hiệu chuẩn. Độ đục là phần trăm tương đối, không phải NTU.
- Firmware luôn báo `sensorOk = true`, chưa phát hiện được cảm biến hỏng hay tuột dây.
- `DEVICE_KEY` cũng gọi được REST API, nên cần bảo vệ như mật khẩu quản trị.

## Tác giả

Ngô Bỉnh Hoàng
