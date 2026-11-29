# Hợp đồng API mà frontend đang kỳ vọng

Đây là hợp đồng của **frontend và fixture**, chưa phải xác nhận backend đã triển khai.
Backend hoàn thành đến đâu sẽ đối chiếu DTO, endpoint và auth đến đó trước khi bật API thật.

## Quy ước

- Base path `/api`, JSON request/response; upload dùng `FormData` và để browser tự đặt boundary.
- Cookie session cùng origin, `credentials: same-origin`. Không lưu bearer token vào localStorage.
- `GET /auth/session` trả `{user, csrf}`; `user: null` nếu chưa đăng nhập.
- `csrf` có `{token, headerName}`. Frontend cập nhật token từ session/login trước khi mutation.
- Login nhận `{email, password}`, trả `{user, csrf}`. `user` gồm `id`, `fullName`, `email`,
  `role` (`USER`, `ARTIST`, `ADMIN`), `locked`, `avatarUrl`, `bio`.
- Một số mutation đơn giản trả `{ok: true}`, một số trả DTO mới; logout có thể trả 204.
  Frontend kiểm tra xác nhận, ID, trạng thái và version; không coi mọi HTTP 200 là thành công nghiệp vụ.
- Error HTTP: 401 hết phiên, 403 thiếu quyền/CSRF, 409 version cũ, 410 token hết hạn,
  413 tệp lớn, 422 field errors, 429 giới hạn. Lỗi form có thể trả `{fieldErrors: {field: message}}`.
- Danh sách phân trang quản trị dùng `{items, page, pageSize, total}`.
- Mutation có `Idempotency-Key`, `If-Match` hoặc `version` khi repository yêu cầu.
- Gateway thanh toán chỉ cho phép HTTPS host được cấu hình. Quyền Premium chỉ được cập nhật
  từ trạng thái server đã xác nhận, không dựa vào query string callback.

## Nơi đối chiếu hợp đồng theo tính năng

Các repository bên dưới chứa đầy đủ method, path, payload và kiểm tra DTO; fixture
`tools/workflow_fixture.mjs` là mô hình HTTP thực thi để chạy thử các kỳ vọng này.

| Nhóm API | Repository frontend |
| --- | --- |
| `/auth/*`, `/me/profile`, avatar, settings, password | `src/features/account/api/account-repository.js` |
| `/me/sessions`, `/me/email-change`, `/me/account` | `src/features/account/api/security-repository.js` |
| Catalog, thư viện, playlist, stream URL | `src/shared/api/sonora-repository.js` |
| Lịch sử nghe, tìm kiếm | `src/features/music/api/listening-repository.js` |
| Đăng ký nghệ sĩ, upload bài, duyệt bài/hồ sơ | `src/features/artist/api/studio-repository.js` |
| Album nháp, phát hành, public release | `src/features/artist/api/album-repository.js` |
| Community, follow, notifications, onboarding, reports, appeals | `src/features/engagement/api/engagement-repository.js` |
| Plans, subscription, checkout, payment result | `src/features/subscription/api/premium-repository.js` |
| Admin access, overview, users, cases, billing, audit | `src/features/admin/api/admin-repository.js` |

## Thứ tự nối backend sau

1. Chốt cookie/session, CSRF và DTO lỗi; kiểm tra login/logout, session hết hạn và quyền admin.
2. Catalog, chi tiết, audio URL và player; tiếp theo thư viện/playlist/lịch sử.
3. Hồ sơ nghệ sĩ, upload, kiểm duyệt và album.
4. Community, thông báo, bảo mật tài khoản.
5. Premium, VNPay, callback, đối soát trạng thái và quyền lợi.

Mỗi nhóm phải kiểm tra loading/empty/error/permission, refresh trang và dữ liệu lưu thật.
API mode không tự dùng demo khi endpoint thiếu hoặc backend trả lỗi.
