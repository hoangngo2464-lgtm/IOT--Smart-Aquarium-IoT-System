# BECA Self-Hosted IoT & SQLite Server v5.0

Máy chủ Backend tự lưu trữ dữ liệu cho hệ thống bể cá thông minh **BECA**, xây dựng bằng **Node.js + Express + WebSocket + Native SQLite (`node:sqlite`)**.

---

## 1. Cấu trúc thư mục

```text
D:\HOANG\IOT\beca\server\
├── package.json
├── .env.example
├── data/
│   └── beca.db               # Tệp CSDL SQLite lưu vĩnh viễn trên ổ cứng (tự động tạo)
├── public/
│   └── index.html            # Trang Quản trị Server & Xem bảng dữ liệu SQLite
└── src/
    ├── config.js             # Cấu hình cổng (4000), đường dẫn DB, Firebase URL
    ├── db.js                 # Khởi tạo bảng SQLite (WAL mode) & truy vấn chuẩn bị sẵn
    ├── wsHub.js              # Phát dữ liệu thời gian thực qua WebSocket (/ws)
    ├── firebaseBridge.js     # Tự động đồng bộ & sao lưu dữ liệu từ Firebase về SQLite
    ├── routes/
    │   └── api.js            # REST API hiện đại (/api/*) + API tương thích ESP32 (*.json)
    └── server.js             # Điểm khởi chạy máy chủ
```

---

## 2. Cách khởi động Server trên máy tính

Mở Terminal / PowerShell và chạy:

```powershell
cd D:\HOANG\IOT\beca\server
cmd /c "npm start"
```

Sau khi chạy, mở trình duyệt tại:
- **Trang Quản trị Server & Xem CSDL SQLite:** `http://localhost:4000`
- **Giao diện Web BECA Console v5.0 (tự kết nối SQLite Server):** `http://localhost:4000/dashboard`

---

## 3. Hai chế độ vận hành linh hoạt

### Chế độ A: Chạy song song & Sao lưu tự động từ Firebase (Mặc định)
- Không cần nạp lại code cho ESP32!
- ESP32 vẫn gửi dữ liệu lên Firebase như bình thường, còn Server riêng của bạn tự động kéo toàn bộ `/realtime`, `/config`, `/History` về lưu vĩnh viễn trong tệp SQLite `D:\HOANG\IOT\beca\server\data\beca.db` (không bao giờ sợ đầy giới hạn miễn phí trên đám mây).

### Chế độ B: Kết nối trực tiếp ESP32 vào Server riêng (Không cần qua Firebase)
Vì Server đã hỗ trợ sẵn các đường dẫn chuẩn `.json` y hệt Firebase (`/realtime.json`, `/config.json`, `/History/<ts>.json`), trong code Arduino ESP32 (`beca_4.0.3.ino` / `beca_ota.ino`):
1. Xem địa chỉ IP mạng LAN mà Server in ra khi khởi động (ví dụ: `http://192.168.1.15:4000`).
2. Đổi `https://<FB_HOST>` sang `http://192.168.1.15:4000` (dùng `WiFiClient` thường thay cho `WiFiClientSecure` nếu chạy HTTP nội bộ).
3. Nếu có **nhiều mạch ESP32 (nhiều bể cá)**, mỗi mạch chỉ cần gửi vào `/tanks/tank_01/realtime.json`, `/tanks/tank_02/realtime.json` — bảng SQLite đã có sẵn cột `tank_id` để lưu tách biệt từng bể!

---

## 4. Cách mở xem trực tiếp tệp `beca.db`
Bạn có thể xem dữ liệu ngay trên giao diện `http://localhost:4000`, xuất ra Excel CSV (`/api/export/csv`), hoặc cài Extension **"SQLite Viewer"** ngay trong VS Code và nhấp vào file `D:\HOANG\IOT\beca\server\data\beca.db` để xem toàn bộ 4 bảng (`sensor_history`, `realtime_state`, `device_config`, `event_logs`).

