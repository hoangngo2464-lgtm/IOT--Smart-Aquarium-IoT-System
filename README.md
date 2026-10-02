# 🐠 BECA – Smart Aquarium IoT System

**BECA (Bể Cá IoT)** là dự án xây dựng hệ thống giám sát và điều khiển bể cá thông minh ứng dụng Internet of Things (IoT). Hệ thống sử dụng ESP32 để thu thập dữ liệu cảm biến, điều khiển các thiết bị trong bể cá và đồng bộ dữ liệu lên nền tảng đám mây. Người dùng có thể theo dõi trạng thái bể cá và thực hiện các thao tác điều khiển thông qua giao diện web.

Dự án hướng đến việc tự động hóa quá trình chăm sóc bể cá, hỗ trợ theo dõi chất lượng nước và giúp người dùng quản lý hệ thống từ xa thuận tiện hơn.

## 🌐 Demo

* **Giao diện web:** https://beca-theta.vercel.app
* **Mã nguồn:** https://github.com/hoangngo2464-lgtm/beca

## ✨ Chức năng chính

### 1. Giám sát chất lượng nước

* Thu thập dữ liệu từ cảm biến TDS để theo dõi chỉ số tổng chất rắn hòa tan trong nước.
* Đọc dữ liệu cảm biến độ đục (Turbidity) để hỗ trợ đánh giá độ trong của nước.
* Hiển thị dữ liệu cảm biến trên giao diện web.
* Theo dõi các chỉ số và đối chiếu với ngưỡng cấu hình để hỗ trợ phát hiện những thay đổi bất thường.

### 2. Điều khiển thiết bị từ xa

* Bật/tắt máy bơm nước thông qua giao diện web.
* Điều khiển đèn chiếu sáng của bể cá.
* Hỗ trợ chế độ điều khiển tự động và thủ công theo cấu hình hệ thống.
* Thiết lập lịch hoạt động cho đèn.

### 3. Giao diện giám sát trực quan

* Hiển thị trạng thái hoạt động của máy bơm và đèn.
* Theo dõi các thông số chất lượng nước.
* Hiển thị thông tin trạng thái tổng quan của bể cá.
* Tích hợp giao diện phân tích dữ liệu và trợ lý AI hỗ trợ người dùng tìm hiểu tình trạng bể cá.

### 4. Kết nối IoT và lưu trữ dữ liệu

* Sử dụng Wi-Fi để kết nối ESP32 với hệ thống trực tuyến.
* Sử dụng Firebase Realtime Database để đồng bộ dữ liệu cảm biến và trạng thái điều khiển.
* Đồng bộ dữ liệu giữa thiết bị và giao diện web.
* Hỗ trợ lưu tạm dữ liệu khi mất kết nối và đồng bộ lại khi Wi-Fi được khôi phục.

### 5. Cập nhật firmware OTA

* Hỗ trợ cập nhật firmware ESP32 qua mạng Wi-Fi mà không cần nạp chương trình qua cáp USB trong mỗi lần cập nhật.
* Theo dõi tiến trình cập nhật.
* Gửi trạng thái cập nhật lên hệ thống để giao diện web hiển thị.
* Thông báo trạng thái cập nhật thành công hoặc thất bại.

## 🏗️ Kiến trúc hệ thống

Hệ thống được tổ chức thành ba thành phần chính:

1. **Thiết bị phần cứng:** ESP32, cảm biến và các thiết bị chấp hành.
2. **Nền tảng dữ liệu:** Firebase Realtime Database dùng để trao đổi dữ liệu và lưu cấu hình.
3. **Giao diện người dùng:** Website dùng để giám sát thông số, điều khiển thiết bị và quản lý cấu hình.

### Sơ đồ hoạt động

```mermaid
flowchart TD
    A[Cảm biến TDS] --> D[ESP32]
    B[Cảm biến độ đục] --> D
    D --> E[Xử lý dữ liệu]
    E --> F[Firebase Realtime Database]
    F <--> G[Giao diện Web]
    G --> H[Thay đổi cấu hình / Điều khiển]
    H --> F
    F --> D
    D --> I[Điều khiển máy bơm]
    D --> J[Điều khiển đèn]
```

Sơ đồ kiến trúc tổng quan của dự án cũng được lưu trong repository.

## 🧰 Công nghệ sử dụng

| Thành phần                   | Công nghệ                                      |
| ---------------------------- | ---------------------------------------------- |
| Vi điều khiển                | ESP32                                          |
| Lập trình firmware           | Arduino IDE, C/C++                             |
| Kết nối không dây            | Wi-Fi                                          |
| Cơ sở dữ liệu thời gian thực | Firebase Realtime Database                     |
| Giao diện người dùng         | HTML, CSS, JavaScript                          |
| Triển khai website           | Vercel                                         |
| Cập nhật phần mềm            | OTA (Over-The-Air)                             |
| Phân tích AI                 | Groq API, mô hình Llama 3.3 trên giao diện web |

## 📁 Cấu trúc repository

```text
beca/
├── app/                                  # Thư mục ứng dụng
├── Sơ đồ kiến trúc tổng quan hệ thống IoT bể cá.png
├── beca_4.0.3.ino.bin                    # Firmware đã biên dịch
├── beca_ota.ino                          # Mã nguồn firmware có hỗ trợ OTA
├── index.html.html                       # Tệp giao diện web
├── wepro.html                            # Giao diện web phiên bản phát triển
└── README.md                             # Tài liệu dự án
```

## 🚀 Hướng dẫn sử dụng

### 1. Truy cập giao diện web

Mở đường dẫn:

https://beca-theta.vercel.app

Giao diện web là nơi người dùng theo dõi dữ liệu cảm biến, trạng thái thiết bị và cấu hình các chức năng được hỗ trợ.

### 2. Chuẩn bị phần cứng

Các thành phần chính của hệ thống gồm:

* ESP32.
* Cảm biến TDS.
* Cảm biến độ đục.
* Mạch điều khiển máy bơm.
* Mạch điều khiển đèn.
* Nguồn cấp phù hợp.
* Màn hình LCD nếu sử dụng cấu hình phần cứng tương ứng.

Cần đối chiếu sơ đồ đấu nối và các chân GPIO được khai báo trong firmware trước khi kết nối phần cứng.

### 3. Cấu hình Firebase

* Tạo hoặc sử dụng một dự án Firebase.
* Kích hoạt Firebase Realtime Database.
* Cấu hình thông tin kết nối tương ứng trong firmware và giao diện web.
* Thiết lập quy tắc bảo mật cho cơ sở dữ liệu trước khi vận hành.
* Đảm bảo ESP32 và giao diện web cùng sử dụng đúng cấu trúc dữ liệu.

**Lưu ý:** Không công khai mật khẩu Wi-Fi, khóa bí mật hoặc thông tin xác thực của Firebase trong repository.

### 4. Nạp firmware cho ESP32

1. Cài đặt Arduino IDE và gói hỗ trợ ESP32.
2. Mở file `beca_ota.ino`.
3. Cài đặt các thư viện cần thiết theo phần khai báo trong mã nguồn.
4. Kiểm tra cấu hình Wi-Fi, Firebase và chân kết nối phần cứng.
5. Chọn đúng board ESP32 và cổng COM.
6. Biên dịch và nạp chương trình.
7. Theo dõi Serial Monitor để kiểm tra trạng thái khởi động và kết nối mạng.

Khi cấu hình Wi-Fi lần đầu, firmware sử dụng WiFiManager với tên mạng cấu hình `BE_CA_IOT`.

### 5. Vận hành hệ thống

Sau khi ESP32 kết nối thành công:

* Kiểm tra dữ liệu cảm biến trên giao diện web.
* Thử bật/tắt máy bơm và đèn.
* Kiểm tra chế độ hoạt động và lịch chiếu sáng.
* Theo dõi trạng thái kết nối và quá trình đồng bộ dữ liệu.

Chỉ thử nghiệm thiết bị chấp hành sau khi đã kiểm tra nguồn cấp, mạch driver và các điều kiện an toàn điện.

## 🔄 Cập nhật firmware OTA

Firmware hỗ trợ nhận đường dẫn firmware mới thông qua cấu hình trên Firebase và thực hiện cập nhật qua mạng.

Quy trình tổng quát:

1. Chuẩn bị firmware tương thích với phần cứng.
2. Đưa firmware lên địa chỉ có thể tải xuống.
3. Cấu hình đường dẫn OTA theo cơ chế được triển khai trong mã nguồn.
4. Theo dõi tiến trình cập nhật trên giao diện web hoặc LCD.
5. Kiểm tra trạng thái thiết bị sau khi cập nhật.

Không ngắt nguồn ESP32 trong quá trình cập nhật. Chỉ sử dụng firmware đúng phiên bản và đúng phần cứng.

## 🤖 Phân tích dữ liệu bằng AI

Giao diện web tích hợp khu vực trợ lý AI sử dụng Groq API và mô hình Llama 3.3.

Chức năng này hướng đến việc hỗ trợ người dùng tìm hiểu các thông số và tình trạng bể cá dựa trên dữ liệu được cung cấp. Đây là thành phần hỗ trợ phân tích trên giao diện web, không đồng nghĩa với việc ESP32 đang chạy mô hình AI trực tiếp.

Để sử dụng, cần cấu hình API key theo hướng dẫn trên giao diện. Không đưa API key bí mật vào mã nguồn công khai hoặc chia sẻ trong repository.

## 🎯 Mục tiêu và ý nghĩa

Dự án được xây dựng nhằm:

* Ứng dụng IoT vào giám sát và quản lý bể cá.
* Tự động hóa một số thao tác chăm sóc bể cá.
* Hỗ trợ người dùng theo dõi chất lượng nước và trạng thái thiết bị từ xa.
* Thực hành tích hợp vi điều khiển, cảm biến, cơ sở dữ liệu đám mây và giao diện web.
* Tìm hiểu cơ chế cập nhật firmware từ xa và xử lý khi mất kết nối mạng.

## 🔧 Hướng phát triển

* Hiệu chuẩn cảm biến để cải thiện độ tin cậy của dữ liệu.
* Bổ sung biểu đồ lịch sử và thống kê chất lượng nước.
* Cải thiện cảnh báo khi các thông số vượt ngưỡng cấu hình.
* Tăng cường bảo mật cho kết nối và cơ sở dữ liệu.
* Hoàn thiện cơ chế lưu trữ dữ liệu khi mất mạng.
* Phát triển thêm các chức năng phân tích dữ liệu nhằm hỗ trợ chăm sóc bể cá.

## 👨‍💻 Tác giả

**Ngô Bỉnh Hoàng**

GitHub: [@hoangngo2464-lgtm](https://github.com/hoangngo2464-lgtm)
