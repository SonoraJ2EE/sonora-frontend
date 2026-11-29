# Kiến trúc frontend độc lập

## Runtime

Hai ứng dụng HTML được Vite phục vụ và build: `index.html` (người nghe/nghệ sĩ) và
`admin/index.html` (quản trị). Các trang trong `src/features/**/pages/` là HTML partial
thuần, ghép qua `<!-- include: src/... -->` tại dev/build. Không còn Thymeleaf hoặc
controller Spring để render trang. CSS và ES modules được bundle, tài nguyên `public/`
được copy sang `dist/`. Thay đổi HTML partial sẽ reload trang khi dev.

Giữ JavaScript modules hiện có để bảo toàn hành vi. Không chuyển sang React/TypeScript
trong lần tách runtime này. Tài liệu `Sonora_Frontend_Proposed_Tree.md` là đề xuất tham khảo.

## Dữ liệu và phiên

`src/app/config.js` đọc `VITE_DATA_MODE`, `VITE_API_BASE`, `VITE_PAYMENT_HOSTS`.
Mặc định `demo`; chọn `api` là quyết định cấu hình rõ ràng. Các repository giữ chung
interface giữa hai mode; component không cần tự gọi backend hoặc tự chọn dữ liệu dự phòng.
`window.SONORA_CONFIG` được fixture HTTP dùng để cấu hình khi không chạy qua Vite.

Demo dùng localStorage. Mật khẩu không được xác thực hoặc lưu lại. Người nghe và admin
chia sẻ workspace nghiệp vụ, nhưng admin có session riêng qua `createScopedDemoWorkspace`.
Vì vậy đăng nhập/đăng xuất admin không đổi người nghe và ngược lại; hồ sơ nghệ sĩ,
bài gửi duyệt, báo cáo và quyết định admin được nhìn thấy qua cả hai ứng dụng khi tải lại dữ liệu.
Dữ liệu không đồng bộ giữa máy, trình duyệt hay origin khác nhau.

Trong API mode, session và CSRF được lấy bằng HTTP JSON, không đọc token từ server template.
HTTP client dùng cookie cùng origin; `API_PROXY_TARGET` chỉ phục vụ dev. Khi deploy,
reverse proxy `/api` đến backend. Backend vẫn chịu trách nhiệm xác thực và phân quyền thật.

## Các luồng được giữ lại

| Nhóm | Route/luồng frontend |
| --- | --- |
| Khám phá và nghe | home, search, discover, song, artist, album, hàng đợi, shuffle/repeat, lịch sử |
| Thư viện | library, liked, playlist, chỉnh sửa/chia sẻ playlist, shared-playlist, following |
| Tài khoản | login, register, forgot-password, reset-password, verify-email, profile, settings |
| Bảo mật | account-security, phiên đăng nhập, đổi email, confirm-email, xóa tài khoản |
| Nghệ sĩ | artist-application, artist-studio, artist-upload, artist-albums, album-editor, release |
| Cộng đồng | community, user, notifications, onboarding, reports, appeals |
| Premium | premium, checkout, payment-result, subscription, kết quả demo thành công/hủy/thất bại |
| Admin | overview, songs, applications, users, reports, appeals, billing, audit, access và các trang chi tiết |

Trang nghe nhạc ghép 38 view; admin ghép 8 view và hiển thị các mục nghiệp vụ trong view
quản trị chính. Hash router giữ URL khi reload. Route quản trị trên trang người nghe chuyển
sang `/admin/`. Các trạng thái loading, empty, error, permission và xác nhận thao tác vẫn
nằm trong feature modules hiện có.

## Kiểm chứng và giới hạn

`npm test` kiểm tra syntax/import, HTML ghép hoàn chỉnh, ID/route trùng, repository,
nghiệp vụ và HTTP fixture. Kiểm thử runtime xác nhận session admin độc lập, dữ liệu dùng chung
và luồng gửi hồ sơ → duyệt → cập nhật quyền. `npm run build` tạo cả hai entry production.
CI thực hiện test và build trên Node 22.

Demo chưa chứng minh tích hợp backend thật. Email, OAuth, upload bền vững, audio streaming,
VNPay và xác thực/phân quyền server cần kiểm tra lại khi backend sẵn sàng. Font, icon và
ảnh demo hiện có dùng URL ngoài nên bản demo chưa phải bản offline hoàn toàn.
