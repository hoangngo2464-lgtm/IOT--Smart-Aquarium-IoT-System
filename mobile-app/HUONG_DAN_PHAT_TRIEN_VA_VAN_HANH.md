# Hướng dẫn viết, phát triển và vận hành BECA Smart Aquarium

Tài liệu này mô tả ứng dụng Flutter trong thư mục dự án và cách hoạt động thực tế từ ESP32 → máy chủ → điện thoại. Mục đích là giúp người mới có thể cài đặt, chạy, sửa và mở rộng ứng dụng mà không cần chỉ đọc từng file UI.

---

## 1. Tổng quan ứng dụng

**BECA Smart Aquarium** là ứng dụng Android dùng để:

- Giám sát TDS (tạp chất hòa tan) và độ đục của nước.
- Xem trạng thái máy bơm lọc, đèn chiếu sáng và ESP32.
- Điều khiển máy bơm và đèn theo chế độ tự động hoặc thủ công.
- Cài ngưỡng cảnh báo, lịch bật/tắt đèn và cấu hình thông báo.
- Xem biểu đồ lịch sử đo.
- Phân tích chất lượng nước bằng Groq hoặc Google Gemini.
- Xem nhật ký kết nối, cảnh báo, điều khiển, AI và OTA.
- Cập nhật firmware ESP32 từ xa bằng OTA.

Ứng dụng được viết bằng Flutter/Dart. Giao diện dùng Light Mode và Material 3. Dữ liệu chủ yếu đi qua BECA Server; Firebase Realtime Database vẫn được giữ làm phương án dự phòng.

---

## 2. Công nghệ và thư viện

Các thư viện chính trong `pubspec.yaml`:

| Thư viện | Vai trò |
|---|---|
| `firebase_core` | Khởi tạo Firebase |
| `firebase_database` | Đọc/ghi dữ liệu từ Firebase Realtime Database |
| `fl_chart` | Vẽ biểu đồ đường |
| `google_fonts` | Sử dụng font Inter |
| `flutter_local_notifications` | Thông báo cảnh báo trên Android |
| `http` | Gọi REST API của BECA Server và API AI |
| `web_socket_channel` | Nhận dữ liệu thời gian thực qua WebSocket |
| `shared_preferences` | Lưu cài đặt, API Key, nhật ký và kết quả AI |
| `intl` | Định dạng ngày và giờ |

---

## 3. Cấu trúc thư mục quan trọng

```text
lib/
├── main.dart                 # Điểm khởi động ứng dụng
├── app.dart                  # Tạo controller, theme và 5 tab điều hướng
├── theme.dart                # Bảng màu, font, AppBar, nút và card
├── firebase_options.dart     # Cấu hình Firebase theo từng nền tảng
├── models/
│   └── aquarium_state.dart   # State, lịch sử, nhật ký, kết quả AI, thiết bị
├── services/
│   ├── firebase_service.dart # Lớp kết nối BECA Server/Firebase
│   ├── aquarium_controller.dart # ViewModel trung tâm
│   ├── api_service.dart      # Gọi Groq hoặc Gemini
│   └── notification_service.dart # Tạo thông báo Android
├── screens/
│   ├── overview_screen.dart  # Tổng quan
│   ├── devices_screen.dart   # Danh sách thiết bị
│   ├── ota_screen.dart       # Cập nhật OTA
│   ├── monitoring_screen.dart # Biểu đồ
│   ├── ai_analytics_screen.dart # Phân tích AI
│   ├── events_screen.dart    # Nhật ký
│   └── settings_screen.dart  # Cài đặt
└── widgets/
    └── common.dart           # Card, pill, hộp thoại dùng chung
```

Các file trong `android/` chứa cấu hình Android, Gradle và `google-services.json`.

---

## 4. Cách ứng dụng khởi động

### 4.1. `main.dart`

Luồng khởi động:

1. Gọi `WidgetsFlutterBinding.ensureInitialized()`.
2. Khởi tạo Firebase trong tối đa 15 giây.
3. Khởi tạo local notification nếu không chạy trên web.
4. Nếu Firebase khởi tạo thất bại, hiển thị màn hình lỗi có thể đọc được.
5. Nếu Firebase khởi tạo thành công, chạy `BecaApp`.

Mục tiêu của bước này là tránh màn hình trắng khi cấu hình Firebase hoặc thiết bị mạng bị lỗi.

### 4.2. `app.dart`

`BecaApp` tạo `AquariumController` và đưa controller vào toàn bộ cây Widget bằng `AquariumScope`.

`AquariumScope` là `InheritedNotifier<AquariumController>`, nên mọi màn hình có thể:

- Đọc `ctrl.state`.
- Đọc lịch sử `ctrl.history`.
- Đọc nhật ký `ctrl.events`.
- Gọi các hàm điều khiển như `sendPumpMode()` và `sendLightMode()`.
- Tự rebuild khi `notifyListeners()` được gọi.

`MainNavigationShell` chứa `IndexedStack` với 5 tab:

1. Tổng quan.
2. Thiết bị.
3. Giám sát.
4. AI & Phân tích.
5. Nhật ký.

`IndexedStack` giữ trạng thái của các màn hình thay vì xóa màn hình khi người dùng chuyển tab.

---

## 5. Kiến trúc MVVM/cách phân chia trách nhiệm

```text
UI Screen
  ↓ gọi hàm hoặc đọc getter
AquariumController
  ↓ gọi
FirebaseService / AiService / NotificationService
  ↓
BECA Server / Firebase / Groq / Gemini
  ↓ dữ liệu hoặc phản hồi
AquariumController cập nhật state
  ↓ notifyListeners()
AquariumScope rebuild các màn hình đang phụ thuộc controller
```

### 5.1. Model

`lib/models/aquarium_state.dart` chứa:

- `AquariumState`: cảm biến, trạng thái thiết bị, cấu hình và OTA.
- `HistoryEntry`: một bản ghi lịch sử đo.
- `EventLogItem`: một sự kiện trong nhật ký.
- `AiPredictionRecord`: kết quả phân tích AI.
- `DeviceInfoItem`: thông tin hiển thị của từng thiết bị.

Các getter quan trọng:

- `tdsAlert` và `turbAlert`: kiểm tra giá trị vượt ngưỡng.
- `tdsLevel` và `turbLevel`: phân loại bình thường, cần chú ý, cảnh báo, mất dữ liệu.
- `waterQuality`: tạo điểm chất lượng nước từ 5 đến 100.
- `waterQualityLabel`: trả về mô tả chất lượng nước.

### 5.2. Controller

`AquariumController` quản lý toàn bộ trạng thái runtime:

- Kết nối máy chủ.
- Trạng thái online/offline của ESP32.
- TDS, độ đục, máy bơm, đèn.
- Cấu hình ngưỡng và lịch đèn.
- Lịch sử.
- Nhật ký.
- Kết quả AI.
- Cài đặt cá nhân.
- Xác nhận lệnh điều khiển.
- Thông báo và watchdog.

Mọi màn hình không nên thay đổi dữ liệu trực tiếp. Hãy gọi controller rồi để controller cập nhật `AquariumState` và gọi `notifyListeners()`.

---

## 6. Cách kết nối dữ liệu

Ứng dụng mặc định sử dụng BECA Server qua `FirebaseService.useBecaServer = true`.

### 6.1. BECA Server

Phần này dùng:

- WebSocket để nhận dữ liệu thời gian thực.
- REST HTTP để đọc lịch sử hoặc gửi cấu hình khi WebSocket chưa sẵn sàng.
- Header `X-BECA-KEY` để xác thực API.
- Header `ngrok-skip-browser-warning` cho máy chủ hiện tại.

WebSocket nhận các event:

| Event | Dữ liệu nhận |
|---|---|
| `init_snapshot` | Dữ liệu realtime, config, OTA và trạng thái ESP32 |
| `realtime` | Cập nhật TDS, độ đục, bơm, đèn và Timestamp |
| `device_status` | Trạng thái online/offline của ESP32 |
| `config` | Ngưỡng, lịch đèn hoặc chế độ điều khiển |
| `ota_status` | Trạng thái và tiến độ OTA |
| `history_append` | Có dữ liệu lịch sử mới |
| `history_imported` | Lịch sử được nhập lại |

WebSocket gửi ping mỗi 25 giây để duy trì kết nối. Nếu mất kết nối, ứng dụng tự thử kết nối lại sau 4 giây.

### 6.2. Firebase fallback

Khi `useBecaServer = false`, ứng dụng đọc trực tiếp:

```text
.info/connected
realtime
config
ota_status
History
```

Cấu trúc dữ liệu chính:

```text
realtime/
  TDS
  Turbidity
  PumpStatus
  LightStatus
  ControlMode
  LightMode
  sensorOk
  offline
  Timestamp

config/
  ControlMode
  LightMode
  tdsTh
  turbTh
  onHour
  offHour
  notifMuted
  otaVersion
  otaUrl
  otaNote
  otaUpdateCount

ota_status/
  status
  progress

History/
  <record-id>/
    tds
    turb
    pump
    light
    ts
    t
    offline
```

---

## 7. Luồng dữ liệu thời gian thực

ESP32 có thể gửi dữ liệu sau đó BECA Server/Firebase phát tin:

```text
ESP32 đo nước
  → gửi /realtime
  → BECA Server hoặc Firebase phát stream
  → FirebaseService tạo Map dữ liệu
  → AquariumController cập nhật AquariumState
  → notifyListeners()
  → Tất cả màn hình liên quan rebuild
```

ESP32 được xem online khi:

- Nhận packet có Timestamp hợp lệ.
- Không nhận cờ `offline`.
- Timestamp tăng hoặc Timestamp ban đầu cách thời điểm hiện tại không quá 25 giây.
- Không mất packet quá 16 giây kể từ lần nhận gần nhất.

Watchdog chạy mỗi 3 giây. Khi vượt 16 giây không nhận packet mới:

- Đánh dấu ESP32 ngoại tuyến.
- Xóa giá trị cảm biến khỏi giao diện thành “Mất dữ liệu”/trạng thái ngoại tuyến.
- Tạo thông báo cục bộ.
- Thêm sự kiện lỗi vào nhật ký.
- Khóa điều khiển bơm và đèn.

---

## 8. Luồng điều khiển máy bơm và đèn

### 8.1. Máy bơm

`ControlMode` trong `/config`:

- `0`: Tự động.
- `1`: Bật thủ công.
- `2`: Tắt thủ công.

Luồng điều khiển:

1. Người dùng bấm nút trên giao diện.
2. `AquariumController.sendPumpMode(mode)` kiểm tra kết nối máy chủ và ESP32.
3. Lệnh được gửi qua WebSocket `set_config` hoặc REST `PATCH /api/config`.
4. Controller đặt `_isSendingPump = true` để hiện trạng thái chờ.
5. Controller chờ tối đa 5.5 giây để `/realtime.ControlMode` phản hồi đúng chế độ.
6. Sau đó ghi sự kiện điều khiển vào nhật ký.
7. Nếu ESP32 không phản hồi kịp, controller vẫn coi lệnh là đã gửi/lưu và báo rằng mạch sẽ đồng bộ ở chu kỳ kế tiếp.

Lệnh không được giả định thành công ngay lập tức. Giao diện chờ xác nhận từ dữ liệu phản hồi hoặc hết thời gian chờ.

### 8.2. Đèn

`LightMode` trong `/config`:

- `0`: Theo lịch.
- `1`: Bật thủ công.
- `2`: Tắt thủ công.

`onHour` và `offHour` xác định khung giờ đèn theo lịch. ESP32 chịu trách nhiệm so giờ và bật/tắt relay thực tế; ứng dụng chỉ gửi cấu hình và hiển thị trạng thái từ `/realtime`.

---

## 9. Cách phân loại cảnh báo nước

Ngưỡng mặc định:

- TDS: `500 ppm`.
- Độ đục: `50%`.

Quy tắc trong `AquariumState`:

| Khoảng | Mức |
|---|---|
| Nhỏ hơn 80% ngưỡng | Bình thường |
| Từ 80% đến ngưỡng | Cần chú ý |
| Vượt ngưỡng | Cảnh báo |
| Ngoại tuyến hoặc không có dữ liệu | Thiếu dữ liệu |

Khi TDS hoặc độ đục vừa chuyển sang cảnh báo, controller:

1. Tạo thông báo cục bộ nếu thông báo chưa bị tắt.
2. Tạo `EventLogItem` mức warning.
3. Lưu tối đa 150 sự kiện vào `SharedPreferences`.

Mã chống lặp (`_prevTdsAlert`, `_prevTurbAlert`) tránh tạo thông báo liên tục trong lúc giá trị vẫn vượt ngưỡng.

---

## 10. Chức năng từng màn hình

### 10.1. Tổng quan

Màn hình `OverviewScreen` hiển thị:

- Tình trạng kết nối máy chủ.
- Tình trạng ESP32.
- Tình trạng đầu đo.
- Điểm chất lượng nước.
- TDS hiện tại và mức TDS.
- Độ đục hiện tại và mức độ đục.
- Điều khiển nhanh máy bơm.
- Điều khiển nhanh đèn.
- Thống kê tổng thiết bị/online/offline/cảnh báo.
- Thẻ chuyển đến nhật ký.
- Hướng dẫn lần đầu.

Bấm “Tắt” máy bơm có hộp thoại xác nhận để tránh tắt nhầm.

### 10.2. Thiết bị

Màn hình `DevicesScreen` liệt kê 5 thiết bị logic:

1. Bộ điều khiển ESP32.
2. Cảm biến TDS.
3. Cảm biến độ đục.
4. Máy bơm.
5. Đèn.

Có:

- Ô tìm kiếm theo tên, mã hoặc vai trò kỹ thuật.
- Bộ lọc tất cả/online/offline.
- Trang chi tiết cho từng thiết bị.
- Liên kết đến màn hình OTA.

Trang chi tiết cho phép điều khiển bơm/đèn và hiển thị:

- Trạng thái online.
- Trạng thái hoạt động.
- Giá trị hiện tại.
- Lần cập nhật gần nhất.
- Cấu hình.
- Vai trò kỹ thuật và chân GPIO.

### 10.3. Giám sát

Màn hình `MonitoringScreen`:

- Hiển thị TDS và độ đục trực tiếp.
- Hiển thị trạng thái bơm và đèn.
- Chọn xem TDS hoặc độ đục trên biểu đồ.
- Chọn khoảng: 1 giờ, 6 giờ, 24 giờ hoặc 7 ngày.
- Chạm vào đường biểu đồ để xem giá trị và thời điểm.
- Hiển thị đường ngưỡng cấu hình.

Biểu đồ lấy dữ liệu từ `ctrl.history`. Các mẫu trong `History` được chuyển thành `HistoryEntry`, sắp xếp theo Timestamp.

### 10.4. AI & Phân tích

Màn hình AI có hai khu vực:

**A. Phân tích nhanh**

Gửi thông số hiện tại đến Groq/Gemini. Nhà cung cấp trả JSON gồm:

- Trạng thái.
- Độ tin cậy.
- Nhận xét ngắn.
- Danh sách lời khuyên.
- Thời gian suy luận thực tế được đo bằng `Stopwatch`.

Kết quả được lưu tối đa 40 bản ghi trong `SharedPreferences`.

**B. Phân tích lịch sử**

Cho phép:

- Chọn ngày bằng thanh trượt.
- Xem TDS trung bình, cao nhất, thấp nhất.
- Xem độ đục trung bình, cao nhất, thấp nhất.
- Xem tỷ lệ thời gian máy bơm chạy.
- Xem tỷ lệ thời gian đèn bật.
- Xem số lượng mẫu đo trong ngày.

### 10.5. Trợ lý hỏi đáp

Tính năng hỏi đáp gửi ngữ cảnh gồm:

- TDS.
- Độ đục.
- Trạng thái bơm.
- Trạng thái đèn.
- Ngưỡng an toàn.

Sau đó gửi câu hỏi của người dùng lên Groq hoặc Gemini. Trả lời được hiển thị trong màn hình AI.

### 10.6. Nhật ký

`EventsScreen` lọc sự kiện theo:

- Tất cả.
- Thông tin.
- Cảnh báo.
- Lỗi.

Nhật ký có thể xóa hoàn toàn sau hộp thoại xác nhận. Dữ liệu đang lưu tối đa 150 sự kiện và được khôi phục khi mở lại app.

### 10.7. Cài đặt

Màn hình `SettingsScreen` có 3 nhóm:

**Ngưỡng và lịch đèn**

- Ngưỡng TDS.
- Ngưỡng độ đục.
- Giờ bật đèn.
- Giờ tắt đèn.

**Người dùng và thông báo**

- Tên người quản lý.
- Tên hệ thống/bể cá.
- Tần suất hiển thị đang tùy chỉnh (2/5/10 giây).
- Bật/tắt cảnh báo trên điện thoại.

Lưu ý: luồng WebSocket/Firebase đẩy dữ liệu theo chu kỳ phía ESP32/máy chủ, nên mục tần suất 2/5/10 giây chủ yếu được lưu làm tùy chọn ứng dụng và không thay đổi trực tiếp chu kỳ đo firmware bằng chính nó.

**AI**

- Chọn Groq hoặc Gemini.
- Chọn mô hình.
- Nhập API Key.

API Key được lưu riêng trong `SharedPreferences`, không lưu trong mã Dart.

---

## 11. OTA cập nhật firmware

Màn hình OTA cho phép:

- Xem phiên bản firmware hiện tại.
- Xem trạng thái OTA.
- Xem phần trăm nạp.
- Kiểm tra cập nhật.
- Nhập phiên bản mới.
- Nhập URL file `.bin`.
- Ghi nội dung ghi chú.
- Gửi yêu cầu OTA.
- Hủy hàng đợi OTA.

Trạng thái OTA:

- `0`: Chờ.
- `1`: Đang tải/nạp.
- `2`: Hoàn tất.
- `3`: Thất bại.

Nếu BECA Server đang dùng, ứng dụng gửi patch cấu hình bằng WebSocket `set_config` hoặc REST `PATCH /api/config`.

Các trường OTA được gửi:

```text
otaVersion
otaUrl
otaNote
otaStatus
otaProgress
```

OTA có thể được xếp hàng ngay cả khi ESP32 tạm thời ngoại tuyến. Khi ESP32 kết nối lại, thiết bị sẽ đọc lệnh OTA từ máy chủ/firmware.

---

## 12. Hướng dẫn cài môi trường

Yêu cầu:

- Flutter SDK tương thích Dart `>=3.0.0 <4.0.0`.
- Android Studio hoặc Android SDK.
- VS Code có extension Flutter và Dart.
- Điện thoại Android hoặc emulator.
- Dịch vụ Firebase hoặc BECA Server đang hoạt động.

Kiểm tra môi trường:

```powershell
flutter doctor
flutter doctor -v
```

Cài package:

```powershell
cd D:\HOANG\HOCMAY\DO_AN\APP
flutter pub get
```

---

## 13. Chạy ứng dụng

### 13.1. Chạy trên điện thoại Android

1. Bật chế độ nhà phát triển.
2. Bật USB Debugging.
3. Cắm điện thoại.
4. Kiểm tra thiết bị:

```powershell
flutter devices
```

5. Chạy:

```powershell
flutter run
```

### 13.2. Chạy trên Chrome

Ứng dụng có hỗ trợ web nhưng thông báo Android không chạy trên web.

```powershell
flutter run -d chrome
```

### 13.3. Chạy bằng Gradle cache tùy chỉnh

Trong môi trường dự án có thể dùng:

```powershell
$env:GRADLE_USER_HOME = 'D:\.gradle'
flutter pub get
flutter run
```

---

## 14. Xuất APK

Tùy chọn Gradle cache:

```powershell
$env:GRADLE_USER_HOME = 'D:\.gradle'
```

APK debug:

```powershell
flutter build apk --debug
```

Kết quả:

```text
build\app\outputs\flutter-apk\app-debug.apk
```

APK release:

```powershell
flutter build apk --release
```

Kết quả:

```text
build\app\outputs\flutter-apk\app-release.apk
```

---

## 15. Kiểm tra theo luồng thực tế

### 15.1. Kiểm tra khởi động

1. Cấp nguồn/khởi động BECA Server và ESP32.
2. Chạy app.
3. Kiểm tra không còn màn hình lỗi Firebase.
4. Mở tab Tổng quan.
5. Kết nối máy chủ phải chuyển sang trạng thái đã kết nối.
6. ESP32 phải chuyển sang online khi nhận Timestamp mới.

### 15.2. Kiểm tra cảm biến

Quan sát sau 2–5 giây:

- TDS đổi khi nước thay đổi.
- Độ đục đổi khi đầu đo có tín hiệu.
- Điểm chất lượng nước thay đổi theo hai ngưỡng.
- Trạng thái cảm biến chuyển sang cảnh báo khi vượt mức.

### 15.3. Kiểm tra điều khiển

1. Mở tab Tổng quan hoặc Trang chi tiết thiết bị.
2. Chọn máy bơm Bật/Tắt/Tự động.
3. Hệ thống hiển thị trạng thái chờ.
4. ESP32 phản hồi mode trong `/realtime`.
5. App ghi thông tin lệnh vào Nhật ký.

Nên kiểm tra cả trường hợp mất mạng và rút nguồn ESP32. Các nút điều khiển phải bị khóa khi controller đánh dấu ESP32 ngoại tuyến.

### 15.4. Kiểm tra watchdog

1. Rút nguồn ESP32.
2. Chờ trên 16 giây.
3. Trạng thái phải chuyển sang ngoại tuyến.
4. TDS/độ đục hiển thị mất dữ liệu.
5. Bơm/đèn bị khóa.
6. Nhật ký ghi sự kiện ESP32 Disconnected.

### 15.5. Kiểm tra OTA

1. Mở tab Thiết bị.
2. Mở Cập nhật phần mềm OTA.
3. Kiểm tra cập nhật mặc định.
4. Gửi bản `.bin`.
5. Quan sát trạng thái 0 → 1 → 2 hoặc 3.
6. Kiểm tra tiến độ và phiên bản hiện tại.

---

## 16. Kiểm thử mã

Chạy phân tích Dart:

```powershell
flutter analyze
```

Chạy test:

```powershell
flutter test
```

Nếu chưa có test, thư mục `test/` có thể mở rộng bằng các test cho:

- `AquariumState.tdsAlert`.
- `AquariumState.turbAlert`.
- Phân loại mức TDS/độ đục.
- Tính `waterQuality`.
- Parse `HistoryEntry.fromMap`.
- Parse `EventLogItem.fromJson`.
- Phân tích 1 giờ/6 giờ/24 giờ/7 ngày.

Khi thay model, đồng thời kiểm tra:

- Firebase parser.
- WebSocket parser.
- Các getter trong state.
- UI đang phụ thuộc state.
- Dữ liệu lưu bằng `SharedPreferences`.

---

## 17. Hướng dẫn thêm tính năng

### 17.1. Thêm dữ liệu realtime mới

Ví dụ thêm trạng thái “máy sục khí”:

1. Thêm field vào `AquariumState`, ví dụ `aeratorStatus`.
2. Thêm tham số vào `copyWith`.
3. Cập nhật listener `/realtime` trong `AquariumController`.
4. Cập nhật `FirebaseService` nếu dữ liệu cần REST/WebSocket riêng.
5. Thêm getter/model cho thiết bị nếu cần.
6. Cập nhật màn hình Tổng quan và Thiết bị.
7. Thêm DeviceInfoItem trong getter `devices`.
8. Thêm test cho parser và state.

Không sửa dữ liệu bằng setState trực tiếp. Hãy dùng controller.

### 17.2. Thêm lệnh điều khiển mới

Các bước:

1. Thêm hàm ghi trong `FirebaseService`, dùng WebSocket hoặc Firebase tương ứng.
2. Thêm hàm nghiệp vụ trong `AquariumController`.
3. Kiểm tra kết nối máy chủ và ESP32.
4. Dùng timeout để tránh treo UI.
5. Chờ phản hồi hoặc báo rằng lệnh đã được lưu.
6. Ghi `EventLogItem`.
7. Gọi `notifyListeners()`.
8. Gọi hàm từ UI bằng `await`.

### 17.3. Thêm một tab mới

1. Tạo file màn hình trong `lib/screens`.
2. Import màn hình vào `app.dart`.
3. Thêm widget vào danh sách `pages`.
4. Thêm `NavigationDestination`.
5. Cập nhật index của các tab hiện có nếu cần.

---

## 18. Cách chỉnh cấu hình quan trọng

### 18.1. Chỉnh BECA Server

Trong `FirebaseService`:

- `useBecaServer`: bật/tắt server.
- `serverHttpUrl`: địa chỉ HTTP/Ngrok.
- `serverApiKey`: khóa API.

Không commit khóa thật hoặc API Key thật lên GitHub. Với ứng dụng phân phối công khai nên chuyển cấu hình nhạy cảm sang biến môi trường hoặc kho cấu hình riêng.

### 18.2. Chỉnh Firebase

Sửa `firebase_options.dart` khi đổi project Firebase.

Android cần đồng bộ `android/app/google-services.json`.

### 18.3. Chỉnh ngưỡng mặc định

Sửa giá trị constructor trong `AquariumState`:

- `tdsTh`.
- `turbTh`.
- `onHour`.
- `offHour`.

Giá trị thực tế sau khi kết nối sẽ được ghi đè bởi dữ liệu `/config`.

### 18.4. Chỉnh giao diện

Chỉnh:

- `lib/theme.dart` cho màu, font, nút, card.
- `lib/widgets/common.dart` cho thành phần dùng chung.
- File màn hình tương ứng cho bố cục riêng.

Bảng màu chính:

- Nền: `#F8FAFC`.
- Card: `#FFFFFF`.
- Màu chính: `#2563EB`.
- Thành công: `#16A34A`.
- Cảnh báo: `#F59E0B`.
- Lỗi: `#DC2626`.

---

## 19. Lưu ý bảo mật

- Không đưa API Key Groq/Gemini trực tiếp vào source.
- API Key AI chỉ nhập ở màn hình Cài đặt.
- Không công khai khóa BECA Server hoặc khóa Firebase admin.
- Firebase config của app mobile không thay thế quy tắc bảo mật Firebase.
- Cần đặt Security Rules để hạn chế đọc/ghi dữ liệu.
- Nên kiểm tra API Key phía BECA Server không hard-code trong mã app nếu phát hành công khai.
- OTA URL cần là đường dẫn tin cậy, tránh nạp file không xác thực.

---

## 20. Các lỗi thường gặp

### 20.1. App báo không thể khởi tạo Firebase

Kiểm tra:

- `google-services.json` nằm tại `android/app`.
- Package name Android khớp project Firebase.
- `firebase_options.dart` có project hiện tại.
- Thiết bị có quyền truy cập mạng.

### 20.2. Dữ liệu không cập nhật

Kiểm tra:

- BECA Server có đang hoạt động.
- Ngrok có còn đổi URL.
- API Key BECA có khớp.
- ESP32 đang online.
- `/realtime.Timestamp` đang tăng.
- WebSocket không bị chặn firewall.

### 20.3. ESP32 báo ngoại tuyến liên tục

Kiểm tra:

- ESP32 có gửi Timestamp mới.
- Đồng hồ thiết bị có đúng.
- Gói tin đến BECA Server/Firebase.
- Thời gian mất gói không vượt 16 giây.
- Không bị chặn bởi cờ `offline`.

### 20.4. Gửi lệnh nhưng thiết bị không đổi

Kiểm tra:

- ESP32 còn online.
- `/config` nhận đúng giá trị.
- Relay, GPIO và dây bơm/đèn hoạt động.
- Firmware ESP32 đang đọc cấu hình định kỳ.
- Không bị ghi đè chế độ bởi logic tự động của ESP32.

### 20.5. AI báo API Key lỗi

Kiểm tra:

- Đã chọn đúng nhà cung cấp.
- Key Groq bắt đầu dạng phù hợp hoặc key Gemini đã kích hoạt API.
- Mô hình được chọn tồn tại và có quyền truy cập.
- Thiết bị kết nối Internet.
- Cấu hình đã lưu bằng nút Lưu khóa.

---

## 21. Mô tả đầu ra và luồng hoàn chỉnh

Một luồng hoạt động điển hình:

```text
1. ESP32 khởi động và kết nối Wi-Fi.
2. ESP32 đọc TDS và độ đục.
3. ESP32 điều khiển relay và ghi trạng thái.
4. ESP32 gửi dữ liệu /realtime.
5. BECA Server hoặc Firebase phát dữ liệu đến app.
6. AquariumController tính online/offline và alert.
7. UI rebuild bằng AquariumScope.
8. Người dùng thay ngưỡng hoặc điều khiển thiết bị.
9. App gửi config qua WebSocket/REST/Firebase.
10. ESP32 đọc config.
11. ESP32 thay relay/mode rồi phản hồi /realtime.
12. App xác nhận lệnh và ghi nhật ký.
13. OTA, AI hoặc cảnh báo chạy trong các luồng phụ.
14. SharedPreferences lưu cài đặt, nhật ký và kết quả AI.
```

---

## 22. Danh sách file nên đọc theo thứ tự

Để hiểu app nhanh nhất, nên đọc theo thứ tự:

1. `lib/main.dart`
2. `lib/app.dart`
3. `lib/models/aquarium_state.dart`
4. `lib/services/firebase_service.dart`
5. `lib/services/aquarium_controller.dart`
6. `lib/screens/overview_screen.dart`
7. `lib/screens/devices_screen.dart`
8. `lib/screens/monitoring_screen.dart`
9. `lib/screens/ai_analytics_screen.dart`
10. `lib/screens/settings_screen.dart`
11. `lib/screens/events_screen.dart`
12. `lib/screens/ota_screen.dart`
13. `lib/theme.dart`
14. `lib/widgets/common.dart`
