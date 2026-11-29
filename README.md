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

Mặc định là **demo**: dữ liệu lưu trong trình duyệt, chưa kết nối backend.
Trang nghe nhạc mở sẵn tài khoản Minh Anh. Vào `/#settings` để đổi vai trò Người nghe / Nghệ sĩ.
Admin đăng nhập bằng `admin@example.test`, mật khẩu minh họa bất kỳ từ 8 ký tự.
Nhấn **Tạo dữ liệu minh họa** trong tổng quan admin để có nội dung chờ duyệt.
Phiên đăng nhập người nghe và admin độc lập, dùng chung dữ liệu nghiệp vụ demo trên cùng origin.

Demo không xác thực mật khẩu, gửi email, upload tệp lên server hay thực hiện thanh toán thật.
Ảnh, font và thư viện icon hiện tải từ các dịch vụ bên ngoài; âm thanh demo phụ thuộc URL mẫu.

## Kiểm tra và build

```sh
npm test
npm run build
npm run preview
```

Build tạo `dist/` dùng được trên static hosting: `/index.html` cho người nghe,
`/admin/index.html` cho quản trị. Preview: http://127.0.0.1:4173/.
Điều hướng dùng hash (`/#library`, `/admin/#admin/songs`) nên reload route không cần Spring controller.

## Chờ tích hợp backend

Giữ `VITE_DATA_MODE=demo` trong giai đoạn phát triển frontend. `.env.example` là cấu hình mẫu.
Chỉ chuyển sang `api` sau khi API đã được đối chiếu với [hợp đồng frontend](docs/architecture/frontend-api-contract.md).
Không có cơ chế tự chuyển sang dữ liệu demo khi API lỗi.

Có thể kiểm tra chế độ HTTP với fixture độc lập trong repo này:

```sh
# Terminal 1: API giả lập cho kiểm thử hợp đồng, không phải backend thật.
npm run fixture
```

Copy `.env.example` thành `.env.local`, đặt:

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE=/api
API_PROXY_TARGET=http://127.0.0.1:8771
```

Sau đó khởi động lại `npm run dev`. Proxy chỉ hoạt động ở dev server.
Khi triển khai API thật cần reverse proxy cùng origin cho `/api`; cookie, CSRF, DTO và
quy tắc nghiệp vụ phải thống nhất với backend. Các biến `VITE_*` là cấu hình công khai, không chứa secret.
Xóa `.env.local` hoặc đặt lại `VITE_DATA_MODE=demo` để quay về demo.

## Cấu trúc

- `index.html`, `admin/index.html`: hai điểm vào ứng dụng.
- `src/features/`: giao diện, luồng và repository theo tính năng.
- `src/shared/`: HTTP client, CSS và tiện ích dùng chung.
- `tools/html.mjs`: ghép HTML partial khi dev/build, không cần template server.
- `tools/workflow_fixture.mjs`: fixture HTTP phục vụ kiểm thử.
- `src/tests/`: kiểm thử repository, luồng, HTTP và runtime độc lập.

Xem [kiến trúc chạy và ma trận luồng](docs/architecture/runtime.md).
