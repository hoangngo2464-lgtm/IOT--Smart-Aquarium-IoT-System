# BECA Console v5.0 — Minimalist Smart Aquarium IoT & AI Dashboard

Giao diện quản trị hệ thống bể cá thông minh **BECA** được thiết kế lại hoàn toàn theo phong cách **Minimalist Modern SaaS Light Mode** (`#F8FAFC` / `#FFFFFF` / `#2563EB`), sử dụng Vanilla JavaScript (ES6 Modules), Chart.js v4, Lucide Icons tối giản và kết nối trực tiếp hai chiều với **Firebase Realtime Database** (`beca3-43b1a`).

## Cấu trúc thư mục

```text
iot-ai-dashboard/
├── index.html
├── README.md
├── css/
│   ├── style.css          # Design System, màu sắc, typography (Inter/JetBrains Mono), khung 3 vùng
│   ├── components.css     # Cards, KPIs, Segmented Controls, Badges, Tables, Modals, Toasts
│   └── responsive.css     # Responsive cho Desktop (1440px), Laptop (1366px), Tablet (768px), Mobile (375px)
├── js/
│   ├── app.js             # Entry point khởi tạo toàn hệ thống
│   ├── data.js            # Data Layer tách biệt (Firebase RTDB + Kênh phụ mô phỏng + LocalStorage)
│   ├── charts.js          # Quản lý tập trung toàn bộ biểu đồ Chart.js
│   ├── navigation.js      # SPA Router, Sidebar thu gọn, Mobile Drawer, Topbar, Notifications
│   ├── dashboard.js       # Trang 1: Tổng quan, 4 KPI Cards, Điều khiển nhanh Bơm/Đèn, Biểu đồ 1h/6h/24h/7d
│   ├── devices.js         # Trang 2: Quản lý thiết bị CRUD, Tìm kiếm/Lọc/Sắp xếp, Chi tiết & Cập nhật OTA
│   ├── monitoring.js      # Trang 3: Giám sát thời gian thực (phân biệt rõ LIVE HARDWARE và SIMULATED)
│   ├── ai-monitoring.js   # Trang 4: Giám sát AI (Groq Llama 3.3 / Gemini), đo độ trễ thực & Hỏi đáp AI
│   ├── analytics.js       # Trang 5: Phân tích dữ liệu, Thanh trượt xem lịch sử các ngày trước & Xuất CSV
│   ├── events.js          # Trang 6: Nhật ký sự kiện, Lọc, Phân trang, Xem chi tiết & Xuất CSV
│   └── settings.js        # Trang 7: Cài đặt ngưỡng ESP32 (/config), AI Key, Chu kỳ làm mới & Hồ sơ
└── assets/
    ├── images/
    └── icons/
```

## Cách chạy trên máy tính

Vì dự án sử dụng chuẩn **ES6 Modules** (`<script type="module">`), trình duyệt yêu cầu mở qua một máy chủ HTTP nội bộ (không mở trực tiếp bằng giao thức `file://`):

### Cách 1: Dùng VS Code Live Server (Nhanh nhất)
1. Mở thư mục `D:\HOANG\IOT\beca\iot-ai-dashboard` trong VS Code.
2. Nhấn chuột phải vào `index.html` -> chọn **Open with Live Server**.

### Cách 2: Dùng Python hoặc Node.js trong Terminal
```powershell
cd D:\HOANG\IOT\beca\iot-ai-dashboard
python -m http.server 5500
```
Sau đó mở trình duyệt tại địa chỉ: `http://localhost:5500`

## Triển khai lên Vercel

Thư mục `iot-ai-dashboard` là chuẩn Static Web hoàn chỉnh, không cần bước biên dịch phức tạp:
- **Framework Preset:** `Other`
- **Root Directory:** `iot-ai-dashboard` (hoặc gốc repo nếu chỉ đẩy thư mục này)
- **Build Command:** *(để trống)*
- **Output Directory:** `.`

