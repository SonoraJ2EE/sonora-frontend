# Sonora Frontend

Frontend Sonora chạy độc lập bằng Vite, HTML, CSS và JavaScript modules. Không cần Java, Spring Boot, Thymeleaf, database hay Python để chạy giao diện.

## Chạy local

Yêu cầu Node.js 22.12+ và npm.

```sh
npm ci
npm run dev
```

- Người nghe: http://127.0.0.1:5173/
- Quản trị: http://127.0.0.1:5173/admin/

Mặc định Vite chuyển tiếp `/api` đến [Sonora Backend trên Render](https://sonora-backend-0vtr.onrender.com).
Danh mục bài hát, phát nhạc, đăng nhập, đăng ký, tên hiển thị, yêu thích và playlist riêng tư dùng API Spring.
API Spring được mô tả trong [hợp đồng đầy đủ](docs/sonora-api-contract.md) và [OpenAPI JSON](docs/sonora.openapi.json).
Chế độ Spring dùng API cho lịch sử nghe, gợi ý, thông báo, thống kê, upload, hồ sơ nghệ sĩ, album/EP, duyệt hồ sơ và xử lý email gửi thất bại.
Cài đặt nghe nhạc, tìm kiếm gần đây và trạng thái đã đọc thông báo được lưu trên thiết bị.
Kiểm duyệt bài hát và khóa người dùng dùng trang quản trị Spring. Các luồng cộng đồng, báo cáo, khiếu nại và quản lý phiên của fixture cần API bổ sung.

Đặt `VITE_DATA_MODE=demo` trong `.env.local` để dùng dữ liệu minh họa lưu trong trình duyệt.
Trang nghe nhạc mở sẵn tài khoản Minh Anh. Vào `/#settings` để đổi vai trò Người nghe / Nghệ sĩ.
Admin demo dùng `admin@example.test` và mật khẩu minh họa bất kỳ từ 8 ký tự.

## Kiểm tra và build

```sh
npm test
npm run build
npm run preview
```

Build tạo `dist/` với `/index.html` cho người nghe và
`/admin/index.html` cho quản trị. Preview: http://127.0.0.1:4173/.
Điều hướng dùng hash (`/#library`, `/admin/#admin/songs`) nên reload route không cần Spring controller.

## Cấu hình API

Khi triển khai `dist/`, cấu hình reverse proxy cùng origin cho `/api/`, `/oauth2/` và `/login/oauth2/` để giữ cookie phiên và CSRF.
Chuyển tiếp public host và scheme qua header `Forwarded`, đăng ký `<frontend-origin>/login/oauth2/code/google` trong Google Cloud và đặt `GOOGLE_SUCCESS_URL=<frontend-origin>/#account` trên backend.

Bản dev và preview ánh xạ `/premium?orderRef=…` sang `/#payment-result/…`.
Khi deploy riêng, cấu hình VNPay trả về endpoint backend qua origin frontend và chuyển hướng phản hồi `303` của endpoint đó về màn hình kết quả frontend với cùng `orderRef`.
Nếu VNPay vẫn trả về origin Render, trang kết quả của backend tiếp tục xử lý lượt quay về. Frontend có thể tra lại đơn trong lịch sử giao dịch.
Proxy trong Vite chỉ phục vụ dev và preview. Các biến `VITE_*` là cấu hình công khai.

Có thể kiểm tra chế độ HTTP với fixture độc lập trong repo này:

```sh
# Terminal 1: API giả lập cho kiểm thử hợp đồng, không phải backend thật.
npm run fixture
```

Copy `.env.example` thành `.env.local`, đặt:

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE=/api
VITE_API_CONTRACT=fixture
API_PROXY_TARGET=http://127.0.0.1:8771
```

Sau đó khởi động lại `npm run dev`. Xóa `.env.local` để quay về backend Render mặc định.

## Cấu trúc

- `index.html`, `admin/index.html`: hai điểm vào ứng dụng.
- `src/features/`: giao diện, luồng và repository theo tính năng.
- `src/shared/`: HTTP client, CSS và tiện ích dùng chung.
- `tools/html.mjs`: ghép HTML partial khi dev/build, không cần template server.
- `tools/workflow_fixture.mjs`: fixture HTTP phục vụ kiểm thử.
- `src/tests/`: kiểm thử repository, luồng, HTTP và runtime độc lập.

Xem [kiến trúc chạy và ma trận luồng](docs/architecture/runtime.md).
