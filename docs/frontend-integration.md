# API contract cho frontend Sonora

Backend hiện chạy tại `https://sonora-backend-0vtr.onrender.com`. Phần dưới chốt contract Google Login và Premium/VNPay. Danh sách API backend đầy đủ có trong [Swagger UI](https://sonora-backend-0vtr.onrender.com/swagger-ui/index.html) và [OpenAPI JSON](https://sonora-backend-0vtr.onrender.com/v3/api-docs).

## Session, CSRF và Google Login

| Request | Phản hồi hoặc cách gọi |
| --- | --- |
| `GET /api/auth/providers` | `200` với `{ "googleEnabled": true, "googleAuthorizationUrl": "/oauth2/authorization/google" }`. Hiện nút Google khi `googleEnabled` là `true`. |
| `GET /oauth2/authorization/google` | Điều hướng trình duyệt đến URL do API providers trả về để bắt đầu đăng nhập. |
| `GET /login/oauth2/code/google` | Callback do Spring xử lý. Đăng nhập thành công tạo session `JSESSIONID` và chuyển hướng tới `GOOGLE_SUCCESS_URL`. |
| `GET /api/auth/me` | `200` với `{ "id": 42, "email": "listener@example.test", "fullName": "Sonora Listener", "role": "USER" }`. `401` khi chưa đăng nhập. Role có thể là `USER`, `ARTIST` hoặc `ADMIN`. |
| `GET /api/auth/csrf` | `200` với `{ "headerName": "X-CSRF-TOKEN", "token": "…" }`. Lấy token mới sau khi đăng nhập và dùng tên header backend trả về cho các request ghi dữ liệu. |
| `POST /api/auth/register` | CSRF và JSON `{ "email": "…", "password": "…", "fullName": "…" }`. Trả `201` với DTO người dùng. Gọi login để mở session. |
| `POST /api/auth/login` | CSRF và JSON `{ "email": "…", "password": "…" }`. Trả `200` với DTO người dùng và cookie phiên. |
| `POST /api/auth/logout` | Session và CSRF. `204` khi đăng xuất thành công. |

Frontend gọi lại `/api/auth/me` và `/api/auth/csrf` sau khi người dùng quay về từ Google. Spring trả `401` với `GOOGLE_LINK_REQUIRED` nếu email Google đã thuộc tài khoản Sonora cần liên kết bằng phương thức đăng nhập hiện có. Tích hợp phần liên kết có thể dùng `GET /api/auth/google/status` và `POST /api/auth/google/link`; request POST trả `{ "authorizationUrl": "…" }` để điều hướng. [Luồng tài khoản và Google Login](spring-services.md)

### Cookie khi deploy frontend riêng

Frontend hiện dùng request cùng origin và Vite proxy `/api` khi chạy local. Khi triển khai, ưu tiên đặt proxy cùng origin cho `/api/**`, `/oauth2/**` và `/login/oauth2/**`. Giữ public host và scheme trong forwarded headers để Spring tạo callback đúng theo origin frontend, rồi đăng ký URL callback đó trong Google Cloud Console. Cùng một origin phải phục vụ bước bắt đầu Google Login, callback và các API session. `GOOGLE_SUCCESS_URL` là URL giao diện sau khi đăng nhập, ví dụ `https://<frontend-host>/#account` nếu frontend đã có route đó. Cookie hiện dùng `SameSite=Lax`; nếu frontend và backend dùng hai site khác nhau, chỉ thêm CORS sẽ chưa đủ để phiên đăng nhập hoạt động ổn định. [Cấu hình session](session-auth-flow.md)

## Premium và VNPay Sandbox

| Request | Phản hồi hoặc cách gọi |
| --- | --- |
| `GET /api/plans` | Công khai. Trả mảng plan với `id`, `code`, `name`, `description`, `priceVnd`, `currency`, `durationDays`, `playlistLimit`, `autoRenew`. `PREMIUM_MONTHLY` hiện là `49000` VND, 30 ngày. `FREE` có giá `0` và `durationDays: null`. |
| `POST /api/payments/create` | Session, CSRF, `Idempotency-Key`, và JSON `{ "planCode": "PREMIUM_MONTHLY" }`. Alias `POST /api/payments/vnpay/create` cùng contract. Trả `201`, header `Location` và DTO đơn trực tiếp. |
| `GET /api/payments/{orderRef}` | Session chủ đơn. Trả cùng DTO đơn với trạng thái mới nhất. |
| `GET /api/payments?page=0&size=20` | Session. Trả mảng đơn của người dùng, mới nhất trước. |
| `GET /api/payments/{orderRef}/transactions` | Session chủ đơn. Trả mảng giao dịch gồm `id`, `provider`, `providerTransactionId`, `responseCode`, `status`, `amountVnd`, `verifiedAt`. |
| `GET /api/subscriptions/me` | Session. Trả `tier` (`FREE`, `PREMIUM`, `ARTIST`), `premiumUntil`, `ownedPlaylists`, `playlistLimit`, `remainingPlaylistSlots`, `canCreatePlaylist`, `autoRenew`. Các hạn mức và thời hạn có thể là `null` tùy tier. |
| `GET /api/subscriptions/me/history?page=0&size=20` | Session. Trả mảng kỳ Premium gồm `id`, `planId`, `paymentOrderId`, `status`, `startsAt`, `endsAt`. |

Ví dụ phản hồi tạo đơn. `paymentUrl` thực tế có query đã ký.

```json
{
  "orderRef": "0123456789abcdef0123456789abcdef",
  "planId": 2,
  "amountVnd": 49000,
  "currency": "VND",
  "durationDays": 30,
  "status": "PENDING",
  "createdAt": "2026-12-01T12:00:00Z",
  "expiresAt": "2026-12-01T12:15:00Z",
  "paidAt": null,
  "paymentUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
  "provider": "VNPAY",
  "checkoutMethod": "GET",
  "checkoutFields": {}
}
```

1. Tạo một `Idempotency-Key` cho mỗi lượt checkout. Dùng lại cùng key nếu retry vì lỗi mạng. Key dài 8–80 ký tự, gồm chữ, số, `_` hoặc `-`. Backend lấy giá và thời hạn theo `planCode`.
2. Lưu `orderRef` để mở lại đơn sau khi đổi trang. Với đơn `PENDING`, validate URL HTTPS và host `sandbox.vnpayment.vn`, sau đó điều hướng trình duyệt tới nguyên `paymentUrl` do backend trả về.
3. Đọc `GET /api/payments/{orderRef}` khi quay lại. Các trạng thái là `PENDING`, `SUCCESS`, `FAILED`, `CANCELED`, `EXPIRED`. Có thể poll mỗi 5 giây khi `PENDING`. Cho phép kiểm tra lại đơn `EXPIRED` vì IPN có thể đến muộn nếu thời điểm thanh toán vẫn trong hạn.
4. Khi đơn là `SUCCESS`, đọc lại `/api/subscriptions/me` để refresh quyền lợi. IPN có chữ ký là sự kiện backend dùng để xác nhận thanh toán. Query trên URL trình duyệt chỉ dùng để điều hướng hoặc tìm đơn.

`GET /api/payments/vnpay/return` hiện xác minh chữ ký rồi trả `303` về `/premium?orderRef=…` trên origin backend cho trình duyệt. Trang này đã chạy được trên Render. Nếu cần đưa khách thẳng về màn kết quả frontend, phần còn thiếu là chốt URL màn kết quả và tích hợp backend redirect hoặc proxy để chuyển được `orderRef`. `GET /api/payments/vnpay/ipn` dành cho server VNPay. [Billing API](billing.md)

## Phần cần nối thêm ở frontend

| Hạng mục | Việc cần làm |
| --- | --- |
| Google Login | Đọc `/api/auth/providers`, thêm nút điều hướng và refresh session sau khi quay về. Chuẩn bị proxy OAuth cùng origin với API khi deploy frontend. |
| Tạo đơn Spring | Bỏ nhánh báo chưa khả dụng trong `premium-repository.js`. Gửi `planCode` và đọc DTO trực tiếp. Fixture hiện dùng `planId` và `{ order, paymentUrl }`. |
| Mapping đơn | Chuyển `orderRef → id`, `amountVnd → amount`, và map `CANCELED` nếu UI đang dùng `CANCELLED`. Áp dụng cùng mapping cho tạo đơn, đọc đơn và lịch sử. Chỉ mở URL checkout của provider `VNPAY`; lịch sử có thể chứa `SEPAY`. |
| Quyền Premium | Bỏ điều kiện fixture `entitlementApplied` và so sánh `subscription.planId` trong chế độ Spring. Dùng `order.status === "SUCCESS"` cho kết quả đơn, rồi đọc tier và `premiumUntil` để cập nhật UI. `ARTIST` có sẵn quyền lợi. |
| Giao diện | Cấu hình `VITE_PAYMENT_HOSTS=sandbox.vnpayment.vn`, thêm trạng thái chờ IPN và chốt màn quay về frontend nếu cần. `autoRenew` luôn là `false`; ẩn nút hủy gia hạn ở chế độ Spring. |

DTO lỗi chuẩn của API gồm `status`, `code`, `message`, `timestamp`, `path`, `fieldErrors`. Các trạng thái frontend cần xử lý gồm `400` khi request không hợp lệ, `401` khi thiếu phiên, `403` khi CSRF sai hoặc tài khoản không được đọc đơn, `404` khi không tìm thấy mã đơn, `409` khi dùng lại key cho gói hoặc provider khác và `503` khi cổng thanh toán chưa được cấu hình. Các màn hình ngoài phạm vi trên có thể đối chiếu endpoint với OpenAPI trước khi nối fixture sang API thật.
