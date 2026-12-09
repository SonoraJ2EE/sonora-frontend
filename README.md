# Sonora Frontend

Giao diện web nghe nhạc Sonora cho người nghe, nghệ sĩ và quản trị viên. Vite build HTML, CSS và JavaScript modules. Các chức năng dùng dữ liệu thật gọi API Spring theo cùng origin.

[Nghe nhạc trên Sonora](https://sonoraj2ee.vercel.app/) · [Sonora Admin](https://sonoraj2ee.vercel.app/admin/) · [Kho mã backend](https://github.com/SonoraJ2EE/Sonora_backend)

## Chức năng chính

| Khu vực | Chức năng |
| --- | --- |
| Nghe nhạc | Tìm kiếm, hàng chờ, phát ngẫu nhiên/lặp, yêu thích, lịch sử nghe và playlist có đổi thứ tự bài |
| Thư viện và cộng đồng | Theo dõi nghệ sĩ, lưu album, chọn gu âm nhạc và tùy chọn công khai hồ sơ |
| Tài khoản | Đăng ký, đăng nhập email hoặc Google, quản lý thiết bị, xác minh email và đặt lại mật khẩu |
| Studio | Nộp hồ sơ nghệ sĩ, đăng nhạc và ảnh bìa, tạo album/EP, sắp thứ tự bài, thêm hoặc thay ảnh bìa album |
| Quản trị | Tổng quan, duyệt bài và hồ sơ nghệ sĩ, xử lý báo cáo/khiếu nại, nhật ký và yêu cầu đối soát giao dịch |
| Premium | Xem gói, thanh toán qua VNPay Sandbox và tra cứu kết quả giao dịch |

Giao diện sáng/tối có trên trang nghe nhạc và quản trị. Studio nhận ảnh album JPG, PNG hoặc WebP tối đa 5 MB. Mở [Album trong Studio](https://sonoraj2ee.vercel.app/#artist-albums), tạo hoặc chỉnh sửa album rồi chọn ảnh và lưu. Album xuất hiện công khai khi có bài hát công khai đã được duyệt.

## Chạy local

Yêu cầu Node.js 22.12+ và npm.

```sh
npm ci
npm run dev
```

- [Trang nghe nhạc local](http://127.0.0.1:5173/)
- [Trang quản trị local](http://127.0.0.1:5173/admin/)

Mặc định Vite dùng hợp đồng Spring và chuyển tiếp API đến [backend trên Render](https://sonora-backend-0vtr.onrender.com). Thao tác ghi ở chế độ này tác động lên dữ liệu của backend đã chọn.

Để dùng Spring Boot trên máy, chạy backend theo [hướng dẫn setup](https://github.com/SonoraJ2EE/Sonora_backend/blob/main/README-SETUP.md), rồi tạo `.env.local` từ [mẫu cấu hình](.env.example).

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE=/api
VITE_API_CONTRACT=spring
API_PROXY_TARGET=http://127.0.0.1:8080
```

Khởi động lại Vite sau khi đổi cấu hình. Đặt `VITE_DATA_MODE=demo` để dùng dữ liệu minh họa lưu trong trình duyệt. Trong chế độ demo, mở `/#settings` để đổi vai trò. Trang quản trị demo dùng `admin@example.test` và mật khẩu minh họa bất kỳ từ 8 ký tự.

## Kiểm tra và build

```sh
npm test
npm run build
npm run preview
```

Build tạo `dist/` với `index.html` cho người nghe và `admin/index.html` cho quản trị. Mở [bản preview local](http://127.0.0.1:4173/). Hai ứng dụng dùng hash để tải lại trực tiếp các route như `/#library` và `/admin/#admin/songs`.

Để chạy kiểm thử phiên trên trình duyệt, cài Chromium bằng `npx playwright install chromium`, rồi chạy `npm run test:browser`.

## Production

Vercel triển khai frontend từ `main`. [`vercel.json`](vercel.json) chuyển tiếp `/api/*`, các đường dẫn Google OAuth và hai trang xác minh email/đặt lại mật khẩu cùng tài nguyên của chúng sang Render. Trình duyệt dùng API cùng origin để giữ cookie phiên và CSRF. `API_PROXY_TARGET` dành cho dev/preview. Biến `VITE_*` là cấu hình công khai.

- Khi đổi domain, đăng ký `<frontend-origin>/login/oauth2/code/google` trong Google Cloud. Đồng bộ `GOOGLE_REDIRECT_URI`, `GOOGLE_SUCCESS_URL=<frontend-origin>/#account`, `FRONTEND_ORIGIN` và `AUTH_PUBLIC_URL` trên backend theo domain triển khai.
- VNPay quay về `/api/payments/vnpay/return`. Backend xác nhận thanh toán qua IPN và frontend đọc lại trạng thái đơn. Bản dev/preview hỗ trợ chuyển `/premium?orderRef=…` sang `/#payment-result/…`.

Xem [hướng dẫn tích hợp](docs/frontend-integration.md), [bản tham khảo API](docs/sonora-api-contract.md) và [OpenAPI JSON đi kèm](docs/sonora.openapi.json). Các tính năng mới có thể xuất hiện trên OpenAPI của backend trước khi bản tham khảo trong repo được cập nhật.

## Fixture HTTP

Để kiểm thử hợp đồng API bằng dữ liệu giả lập, chạy fixture trong terminal riêng.

```sh
npm run fixture
```

Tạo `.env.local` từ `.env.example` và đặt các biến sau.

```dotenv
VITE_DATA_MODE=api
VITE_API_BASE=/api
VITE_API_CONTRACT=fixture
API_PROXY_TARGET=http://127.0.0.1:8771
```

Sau đó khởi động lại `npm run dev`. Bỏ các cấu hình fixture trong `.env.local` để quay về backend Render mặc định.

## Cấu trúc

- `index.html`, `admin/index.html`: hai điểm vào ứng dụng.
- `src/features/`: giao diện, luồng và repository theo tính năng.
- `src/shared/`: HTTP client, CSS và tiện ích dùng chung.
- `tools/html.mjs`: ghép HTML partial khi dev/build, không cần template server.
- `tools/workflow_fixture.mjs`: fixture HTTP phục vụ kiểm thử.
- `src/tests/`: kiểm thử repository, luồng, HTTP và runtime độc lập.

Xem [kiến trúc chạy và ma trận luồng](docs/architecture/runtime.md).
