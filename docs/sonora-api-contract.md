# API contract đầy đủ cho frontend Sonora

Base URL đang chạy trên Render là `https://sonora-backend-0vtr.onrender.com`. Bản này gồm **84 thao tác** trên **67 đường dẫn**. File [OpenAPI JSON](sonora.openapi.json) chứa schema, kiểu dữ liệu, request body, query params và response để import vào Postman hoặc Swagger. Bản contract bổ sung callback Google và một số phản hồi thực tế do Swagger sinh tự động chưa mô tả.

Có thể tra trực tiếp [Swagger UI trên Render](https://sonora-backend-0vtr.onrender.com/swagger-ui/index.html) và [OpenAPI gốc trên Render](https://sonora-backend-0vtr.onrender.com/v3/api-docs).

## Quy ước tích hợp

- Phiên dùng cookie `JSESSIONID`. Lấy `GET /api/auth/csrf` trước request ghi, kể cả đăng nhập, đăng ký và đăng xuất. Gửi token theo `headerName` backend trả về và lấy lại token sau login.
- Khi frontend deploy riêng, dùng proxy cùng origin cho API và đường dẫn OAuth. Giữ cùng origin cho bước bắt đầu Google Login, callback và API session. Cookie hiện dùng `SameSite=Lax`.
- DTO lỗi chuẩn gồm `status, code, message, timestamp, path, fieldErrors`. Frontend xử lý theo HTTP status và `code` khi có.
- Tiền dùng VND nguyên. Các danh sách thanh toán và subscription hỗ trợ `page` bắt đầu từ 0 và `size`. Kiểu và giá trị mặc định của từng tham số nằm trong JSON OpenAPI.
- Upload dùng `multipart/form-data`. Media có thể trả nội dung trực tiếp hoặc `307` tới storage. Luồng SSE dùng `EventSource` và hỗ trợ `Last-Event-ID`.
- Premium dùng đơn VNPay Sandbox. Kết quả đơn lấy qua API owner. Backend xác nhận từ IPN, sau đó frontend đọc lại subscription. Xem [hướng dẫn Google Login và VNPay](frontend-integration.md).

## Đăng nhập và bảo mật tài khoản

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `POST /api/auth/login` | Công khai | `object` | — | 200 | Đăng nhập email và mật khẩu |
| `POST /api/auth/logout` | Session | — | — | 204 | Kết thúc session |
| `POST /api/auth/register` | Công khai | `RegisterRequest` | — | 201 AuthUserResponse | Đăng ký tài khoản Sonora |
| `POST /api/auth/password-reset/request` | Công khai | `EmailRequest` | — | 202 object | Yêu cầu đặt lại mật khẩu qua email |
| `POST /api/auth/password-reset/complete` | Công khai | `ResetRequest` | — | 204 | Đổi mật khẩu bằng token |
| `POST /api/auth/google/link` | Session | — | — | 200 GoogleLinkResponse | Khởi tạo liên kết Google cho tài khoản hiện tại |
| `DELETE /api/auth/google/link` | Session | — | — | 200 | Hủy liên kết Google |
| `POST /api/auth/email-verification/request` | Session | — | — | 202 | Yêu cầu gửi email xác minh |
| `POST /api/auth/email-verification/complete` | Công khai | `TokenRequest` | — | 204 | Xác minh email bằng token |
| `GET /api/auth/providers` | Công khai | — | — | 200 AuthProvidersResponse | Trạng thái bật và URL bắt đầu Google Login |
| `GET /api/auth/me` | Session | — | — | 200 AuthUserResponse | Thông tin cơ bản của phiên đăng nhập |
| `GET /api/auth/google/status` | Session | — | — | 200 GoogleLinkStatus | Kiểm tra Google đã liên kết với tài khoản hiện tại |
| `GET /api/auth/email-verification/status` | Session | — | — | 200 EmailVerificationStatus | Kiểm tra email đã xác minh |
| `GET /api/auth/csrf` | Công khai | — | — | 200 CsrfResponse | Lấy tên header và CSRF token của session |
| `GET /oauth2/authorization/google` | Công khai | — | — | 302 | Bắt đầu Google Login bằng điều hướng trình duyệt |
| `GET /login/oauth2/code/google` | Công khai | — | `code, state, error` | 302 | Callback OAuth, tạo session và chuyển về GOOGLE_SUCCESS_URL |

## Hồ sơ và quyền tài khoản

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/users/me` | Session | — | — | 200 UserResponse | Hồ sơ tài khoản hiện tại |
| `PUT /api/users/me` | Session | `UpdateProfileRequest` | — | 200 UserResponse | Cập nhật hồ sơ tài khoản hiện tại |
| `GET /api/permissions` | Công khai | — | — | 200 PermissionPlan[] | Bảng quyền theo tier |
| `GET /api/entitlements/me` | Session | — | — | 200 AccountEntitlements | Quyền và hạn mức của người dùng hiện tại |

## Danh mục nhạc và media

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/songs/{id}` | Công khai hoặc theo quyền bài hát | — | — | 200 SongResponse | Chi tiết bài hát theo quyền truy cập |
| `PUT /api/songs/{id}` | Session | `UpdateSongRequest` | — | 200 SongResponse | Cập nhật metadata bài hát |
| `DELETE /api/songs/{id}` | Session | — | — | 200 | Xóa bài hát |
| `GET /api/songs/{id}/cover` | Công khai hoặc theo quyền bài hát | — | — | 200 binary / 307 | Ảnh bìa theo quyền truy cập bài hát |
| `PUT /api/songs/{id}/cover` | Session | `multipart object` | — | 200 SongResponse | Thay ảnh bìa bằng multipart |
| `DELETE /api/songs/{id}/cover` | Session | — | — | 200 SongResponse | Gỡ ảnh bìa |
| `PUT /api/songs/{id}/audio` | Session | `multipart object` | — | 200 SongResponse | Thay audio bằng multipart |
| `POST /api/songs/upload` | Session | `multipart UploadSongRequest` | — | 200 SongResponse | Upload audio và metadata bằng multipart |
| `GET /api/songs` | Công khai | — | `q, genreId, page, size` | 200 SongResponse[] | Tìm kiếm và phân trang bài công khai |
| `GET /api/songs/{id}/stream` | Công khai hoặc theo quyền bài hát | — | `Range` | 200 binary / 206 binary / 307 | Phát audio, hỗ trợ Range trên storage local |
| `GET /api/songs/mine` | Session | — | `page, size` | 200 SongResponse[] | Danh sách bài của tài khoản hiện tại |
| `GET /api/genres` | Công khai | — | — | 200 GenreResponse[] | Danh mục thể loại nhạc |

## Thư viện cá nhân

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/playlists/{playlistId}` | Session | — | — | 200 PlaylistResponse | Chi tiết playlist |
| `PUT /api/playlists/{playlistId}` | Session | `UpdatePlaylistRequest` | — | 200 PlaylistResponse | Cập nhật playlist |
| `DELETE /api/playlists/{playlistId}` | Session | — | — | 204 | Xóa playlist |
| `GET /api/playlists` | Session | — | — | 200 PlaylistResponse[] | Danh sách playlist của người dùng |
| `POST /api/playlists` | Session | `CreatePlaylistRequest` | — | 201 PlaylistResponse | Tạo playlist |
| `POST /api/playlists/{playlistId}/songs/{songId}` | Session | — | — | 201 PlaylistSongResponse | Thêm bài vào playlist |
| `DELETE /api/playlists/{playlistId}/songs/{songId}` | Session | — | — | 204 | Gỡ bài khỏi playlist |
| `GET /api/history` | Session | — | — | 200 ListeningHistoryResponse[] | Lịch sử nghe nhạc |
| `POST /api/history` | Session | `RecordListeningRequest` | — | 201 ListeningHistoryResponse | Ghi lượt nghe |
| `POST /api/favorites/{songId}` | Session | — | — | 201 FavoriteResponse | Thêm bài vào yêu thích |
| `DELETE /api/favorites/{songId}` | Session | — | — | 204 | Xóa bài khỏi yêu thích |
| `GET /api/playlists/{playlistId}/songs` | Session | — | — | 200 PlaylistSongResponse[] | Danh sách bài trong playlist |
| `GET /api/favorites` | Session | — | — | 200 FavoriteResponse[] | Danh sách bài yêu thích |

## Gợi ý và thống kê

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/stats/me` | Session | — | `page, size` | 200 Totals | Thống kê tổng theo bài |
| `GET /api/stats/me/top-tracks` | PREMIUM hoặc ARTIST | — | `from, to, limit` | 200 TrackPlays[] | Bài đứng đầu theo lượt nghe |
| `GET /api/stats/me/daily` | PREMIUM hoặc ARTIST | — | `from, to` | 200 DailyPlays[] | Thống kê theo ngày |
| `GET /api/recommendations` | Session | — | `limit` | 200 RecommendationResponse | Gợi ý nhạc cho người dùng hiện tại |

## Nghệ sĩ

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/artists/me` | ARTIST | — | — | 200 ArtistProfileResponse | Hồ sơ nghệ sĩ hiện tại |
| `PUT /api/artists/me` | ARTIST | `UpdateArtistProfileRequest` | — | 200 ArtistProfileResponse | Cập nhật hồ sơ nghệ sĩ |
| `PUT /api/artists/me/releases/{id}` | ARTIST | `ReleaseRequest` | — | 200 ArtistRelease | Cập nhật bản phát hành |
| `DELETE /api/artists/me/releases/{id}` | ARTIST | — | — | 200 | Xóa bản phát hành |
| `PUT /api/artists/me/releases/{id}/songs` | ARTIST | `TrackRequest` | — | 200 ReleaseResponse | Cập nhật danh sách bài trong bản phát hành |
| `PUT /api/artists/me/pinned-song` | ARTIST | `PinRequest` | — | 200 SongResponse | Ghim bài hát |
| `DELETE /api/artists/me/pinned-song` | ARTIST | — | — | 200 | Gỡ ghim bài hát |
| `PUT /api/artists/me/avatar` | ARTIST | `multipart object` | — | 200 ArtistProfileResponse | Thay avatar nghệ sĩ bằng multipart |
| `DELETE /api/artists/me/avatar` | ARTIST | — | — | 200 ArtistProfileResponse | Gỡ avatar nghệ sĩ |
| `GET /api/artists/me/releases` | ARTIST | — | `page, size` | 200 ReleaseResponse[] | Danh sách bản phát hành của nghệ sĩ |
| `POST /api/artists/me/releases` | ARTIST | `ReleaseRequest` | — | 201 ArtistRelease | Tạo bản phát hành |
| `POST /api/artist-applications` | Session | `SubmitArtistApplicationRequest` | — | 201 ArtistApplication | Nộp hồ sơ đăng ký nghệ sĩ |
| `GET /api/artists/{userId}` | Công khai | — | — | 200 ArtistProfileResponse | Hồ sơ nghệ sĩ công khai |
| `GET /api/artists/{userId}/releases` | Công khai | — | `page, size` | 200 ReleaseResponse[] | Danh sách bản phát hành công khai |
| `GET /api/artists/{userId}/pinned-song` | Công khai | — | — | 200 SongResponse | Bài hát được ghim công khai |
| `GET /api/artists/{id}/avatar` | Công khai | — | — | 200 binary / 307 | Ảnh đại diện nghệ sĩ |
| `GET /api/artist-applications/me` | Session | — | `page, size` | 200 ArtistApplication[] | Hồ sơ đăng ký nghệ sĩ của tài khoản hiện tại |

## Premium và thanh toán

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `POST /api/payments/create` | Session | `CreatePaymentRequest` | `Idempotency-Key` | 201 PaymentOrderResponse | Tạo checkout VNPay theo planCode |
| `POST /api/payments/vnpay/create` | Session | `CreatePaymentRequest` | `Idempotency-Key` | 201 PaymentOrderResponse | Alias tạo checkout VNPay |
| `GET /api/subscriptions/me` | Session | — | — | 200 SubscriptionView | Tier và thời hạn Premium hiện tại |
| `GET /api/subscriptions/me/history` | Session | — | `page, size` | 200 SubscriptionPeriodResponse[] | Lịch sử các kỳ Premium |
| `GET /api/plans` | Công khai | — | — | 200 PlanResponse[] | Gói Free và Premium đang mở |
| `GET /api/payments` | Session | — | `page, size` | 200 PaymentOrderResponse[] | Lịch sử đơn của người dùng |
| `GET /api/payments/{ref}` | Session | — | — | 200 PaymentOrderResponse | Trạng thái đơn theo orderRef |
| `GET /api/payments/{ref}/transactions` | Session | — | — | 200 PaymentTransactionResponse[] | Giao dịch đã ghi nhận của đơn |
| `GET /api/payments/vnpay/return` | Công khai | — | — | 200 VnpayReturnResponse / 303 | Xác minh chữ ký và điều hướng trình duyệt về trang kết quả |
| `GET /api/payments/vnpay/ipn` | Công khai | — | — | 200 VnpayIpnResponse | Thông báo server-to-server có chữ ký từ VNPay |

## Thông báo

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/notifications` | Session | — | `after, limit` | 200 Notice[] | Đọc thông báo theo cursor |
| `GET /api/notifications/stream` | Session | — | `Last-Event-ID, after` | 200 SSE | Theo dõi thông báo qua SSE |

## Quản trị

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `POST /api/admin/email-deliveries/{id}/retry` | ADMIN | — | — | 202 | Đưa email thất bại vào hàng đợi gửi lại |
| `POST /api/admin/artist-applications/{id}/reject` | ADMIN | `ArtistApplicationReviewRequest` | — | 200 ArtistApplication | Từ chối hồ sơ nghệ sĩ |
| `POST /api/admin/artist-applications/{id}/approve` | ADMIN | `ArtistApplicationReviewRequest` | — | 200 ArtistApplication | Duyệt hồ sơ nghệ sĩ |
| `GET /api/admin/email-deliveries` | ADMIN | — | `page, size` | 200 object[] | Danh sách email gửi thất bại |
| `GET /api/admin/artist-applications` | ADMIN | — | `status, page, size` | 200 ArtistApplication[] | Danh sách hồ sơ nghệ sĩ cho quản trị |

## Vận hành

| Method và đường dẫn | Quyền | Body | Query / header riêng | Phản hồi | Mục đích |
| --- | --- | --- | --- | --- | --- |
| `GET /api/health` | Công khai | — | — | 200 object | Kiểm tra backend có phản hồi |

## Trang HTML và phạm vi API quản trị

Backend phục vụ trang `/premium` và các trang quản trị Spring tại `/admin`, `/admin/users`, `/admin/songs`, `/admin/artist-applications`. Các thao tác khóa tài khoản và kiểm duyệt bài hiện là POST form của các trang quản trị, dùng session ADMIN và CSRF. Frontend cần endpoint JSON riêng nếu muốn thay các luồng form này bằng màn quản trị SPA.
