# BECA Smart Aquarium v5.0 — Ứng dụng Android Giám sát & Điều khiển Bể Cá Thông Minh

Ứng dụng di động **BECA Smart Aquarium – Aquarium IoT & AI Monitoring** được nâng cấp đồng bộ hoàn toàn về giao diện (Light Mode `#F8FAFC` / `#FFFFFF` / `#2563EB`) và nguồn dữ liệu Firebase Realtime Database với website **BECA Console v5.0**, tối ưu hóa sự thân thiện, dễ hiểu cho mọi đối tượng người dùng.

---

## 1. Kiến trúc mã nguồn (`lib/`)

```text
D:\HOANG\HOCMAY\DO_AN\APP\
├── android/                           # Cấu hình dự án Android & google-services.json
├── lib/
│   ├── main.dart                      # Khởi tạo an toàn Firebase & Local Notifications
│   ├── app.dart                       # Khung ứng dụng chính & Bottom Navigation 5 Tab
│   ├── theme.dart                     # Design System (Light Mode, Inter font, nút bấm lớn >= 48px)
│   ├── firebase_options.dart          # Cấu hình kết nối Firebase (beca3-43b1a)
│   ├── models/
│   │   └── aquarium_state.dart        # Model cảm biến, trạng thái, lịch sử, nhật ký & kết quả AI
│   ├── services/
│   │   ├── firebase_service.dart      # Repository đọc/ghi Firebase (/realtime, /config, /History, /ota_status)
│   │   ├── aquarium_controller.dart   # ViewModel trung tâm (MVVM): Watchdog ESP32, khóa Offline, xác nhận lệnh
│   │   ├── api_service.dart           # Trợ lý AI Groq / Google Gemini đo thời gian suy luận thực tế
│   │   └── notification_service.dart  # Hệ thống thông báo đẩy cục bộ trên Android
│   ├── widgets/
│   │   └── common.dart                # Các thành phần UI thân thiện dùng chung & hộp thoại xác nhận
│   └── screens/
│       ├── overview_screen.dart       # Tab 1: Tổng quan (Chất lượng nước, Điều khiển nhanh, Kết nối)
│       ├── devices_screen.dart        # Tab 2: Thiết bị (Danh sách, Tìm kiếm/Lọc, Trang chi tiết thiết bị)
│       ├── ota_screen.dart            # Cập nhật phần mềm mạch bể cá từ xa (OTA Firmware)
│       ├── monitoring_screen.dart     # Tab 3: Giám sát thời gian thực (Biểu đồ 1h / 6h / 24h / 7d)
│       ├── ai_analytics_screen.dart   # Tab 4: AI & Phân tích (Nhận diện AI + Thanh trượt lịch sử ngày)
│       ├── events_screen.dart         # Tab 5: Nhật ký sự kiện (Bộ lọc Tất cả / Thông tin / Cảnh báo / Lỗi)
│       └── settings_screen.dart       # Cài đặt ngưỡng nước, lịch đèn, thông báo & API Key AI
└── pubspec.yaml
```

---

## 2. Cấu trúc Firebase Realtime Database dùng chung với Web & ESP32

Ứng dụng giữ nguyên 100% cấu trúc dữ liệu của website BECA Console và mạch ESP32 (`https://beca3-43b1a-default-rtdb.firebaseio.com`):

- **`/realtime`** *(ESP32 ghi mỗi 2 giây → App lắng nghe)*: `TDS`, `Turbidity`, `PumpStatus`, `LightStatus`, `ControlMode`, `LightMode`, `sensorOk`, `offline`, `Timestamp`.
- **`/config`** *(App & Web ghi lệnh → ESP32 đọc mỗi 5 giây)*: `ControlMode` (`0`: Tự động, `1`: Bật, `2`: Tắt), `LightMode` (`0`: Theo lịch, `1`: Bật, `2`: Tắt), `tdsTh`, `turbTh`, `onHour`, `offHour`, `otaVersion`, `otaUrl`, `otaNote`, `otaUpdateCount`.
- **`/ota_status`** *(ESP32 phản hồi tiến độ nạp)*: `status` (`0..3`), `progress` (`0..100`).
- **`/History`** *(Chuỗi lịch sử đo)*: Danh sách bản ghi `{ tds, turb, pump, light, ts, t, offline }`.

---

## 3. Hướng dẫn chạy thử và xuất file APK trên VS Code

Mở Terminal trong VS Code tại thư mục `D:\HOANG\HOCMAY\DO_AN\APP`:

### Chạy trực tiếp trên điện thoại Android cắm cáp (hoặc trình duyệt Chrome để xem nhanh UI):
```powershell
$env:GRADLE_USER_HOME = 'D:\.gradle'
flutter pub get
flutter run
```

### Xuất file APK Debug (cài đặt thử nghiệm nhanh):
```powershell
$env:GRADLE_USER_HOME = 'D:\.gradle'
flutter build apk --debug
```
File xuất ra tại: `build\app\outputs\flutter-apk\app-debug.apk`

### Xuất file APK Release (tối ưu dung lượng cài thực tế):
```powershell
$env:GRADLE_USER_HOME = 'D:\.gradle'
flutter build apk --release
```
File xuất ra tại: `build\app\outputs\flutter-apk\app-release.apk`

---

## 4. Quy trình kiểm tra thực tế với mạch ESP32

1. Cấp nguồn cho mạch ESP32 bể cá và đảm bảo ESP32 đã vào Wi-Fi.
2. Mở ứng dụng **BECA Smart Aquarium** trên điện thoại:
   - Kiểm tra nhãn đầu trang: **`Firebase: Đã kết nối`** và **`ESP32: Đang hoạt động`** chuyển sang màu xanh lá.
   - Xem chỉ số **TDS (ppm)** và **Độ đục (%)** nhảy số trực tiếp theo nước trong bể.
3. Tại mục **Điều khiển nhanh**, bấm **`BẬT`** ở **Máy bơm lọc** hoặc **Đèn chiếu sáng**:
   - Ứng dụng hiện vòng xoay chờ xác nhận, sau 1–5 giây khi mạch đóng Relay và gửi phản hồi về `/realtime`, nhãn trạng thái đổi sang **`ĐANG CHẠY` / `ĐANG BẬT`** kèm thông báo xác nhận.
4. Thử rút nguồn ESP32: sau ~16 giây ứng dụng tự động chuyển sang **`ESP32: Đang ngoại tuyến`**, phát thông báo cảnh báo, ẩn số `0` ảo thành **`Mất dữ liệu`** và tạm khóa các nút bật/tắt để đảm bảo an toàn.
