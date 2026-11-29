# SONORA FRONTEND — RUBRIC-ALIGNED FEATURE TREE

> **ĐỀ XUẤT THAM KHẢO, CHƯA TRIỂN KHAI.** Kiến trúc đang chạy là Vite + JavaScript modules + HTML partials; xem [runtime.md](runtime.md). Cây React/TypeScript dưới đây không phải cấu trúc repo hiện tại.
> Stack: React + TypeScript + Vite + React Router + TanStack Query. Zustand chỉ dùng khi audio player cần global state.
> FE giao tiếp Spring Boot qua HTTP/JSON; không có Java/Thymeleaf trong dự án FE.
> Scope: Web nghe nhạc Sonora, Google OAuth2 Login, 3 roles, VNPay Premium, lịch sử thanh toán, >=10 screens, admin.

## Cây thư mục tổng hợp (từng file)

~~~text
Sonora_frontend/
├── .env.example                                # VITE_API_BASE_URL, URL public
├── .gitignore
├── .github/workflows/frontend-ci.yml           # typecheck, lint, unit tests, build
├── index.html
├── package.json
├── package-lock.json
├── vite.config.ts
├── tsconfig.json
├── tsconfig.app.json
├── eslint.config.js
├── README.md
├── public/
│   ├── favicon.svg
│   └── placeholder-cover.svg
└── src/
    ├── main.tsx
    ├── vite-env.d.ts
    ├── app/
    │   ├── App.tsx                             # App root
    │   ├── providers/
    │   │   ├── AuthProvider.tsx                 # GET /api/auth/me, shared session
    │   │   └── QueryProvider.tsx                # TanStack Query provider
    │   ├── router/
    │   │   ├── index.tsx                        # Routes
    │   │   ├── ProtectedRoute.tsx               # Authenticated users
    │   │   └── RoleGuard.tsx                    # USER/ARTIST/ADMIN UI gating
    │   └── layouts/
    │       ├── MainLayout.tsx                   # Navbar, sidebar, audio player
    │       ├── AuthLayout.tsx
    │       ├── AccountLayout.tsx                 # Profile, subscription
    │       └── AdminLayout.tsx
    │
    ├── shared/
    │   ├── api/
    │   │   ├── httpClient.ts                    # fetch wrapper; credentials include; CSRF
    │   │   ├── apiError.ts                      # Standard error handling
    │   │   └── endpoints.ts                     # Central base URL / endpoints
    │   ├── components/
    │   │   ├── Navbar.tsx
    │   │   ├── Sidebar.tsx
    │   │   ├── Footer.tsx
    │   │   ├── SongCard.tsx
    │   │   ├── CoverImage.tsx
    │   │   ├── RoleBadge.tsx
    │   │   ├── PremiumBadge.tsx
    │   │   ├── ErrorBoundary.tsx
    │   │   └── ui/
    │   │       ├── Button.tsx
    │   │       ├── Input.tsx
    │   │       ├── Modal.tsx
    │   │       ├── Toast.tsx
    │   │       ├── LoadingSpinner.tsx
    │   │       ├── Pagination.tsx
    │   │       ├── EmptyState.tsx
    │   │       └── ConfirmDialog.tsx
    │   ├── hooks/
    │   │   ├── useDebounce.ts
    │   │   └── usePageTitle.ts
    │   ├── lib/
    │   │   ├── formatDate.ts
    │   │   ├── formatDuration.ts
    │   │   └── formatCurrencyVnd.ts
    │   ├── types/
    │   │   ├── api.types.ts                     # ApiError, PaginatedResponse
    │   │   └── role.types.ts                    # USER, ARTIST, ADMIN
    │   └── styles/
    │       ├── globals.css
    │       ├── tokens.css
    │       └── player.css
    │
    ├── features/
    │   ├── auth/
    │   │   ├── api/authApi.ts                   # login/logout/me/register
    │   │   ├── hooks/useAuth.ts
    │   │   ├── components/
    │   │   │   ├── LoginForm.tsx
    │   │   │   ├── RegisterForm.tsx
    │   │   │   └── GoogleLoginButton.tsx        # window location -> backend OAuth2
    │   │   ├── pages/
    │   │   │   ├── LoginPage.tsx                # SCREEN 04
    │   │   │   └── RegisterPage.tsx             # SCREEN 05
    │   │   └── types/auth.types.ts
    │   │
    │   ├── user/
    │   │   ├── api/userApi.ts
    │   │   ├── components/ProfileForm.tsx
    │   │   ├── pages/ProfilePage.tsx            # SCREEN 06
    │   │   └── types/user.types.ts
    │   │
    │   ├── artist/
    │   │   ├── api/artistApi.ts
    │   │   ├── components/
    │   │   │   ├── ArtistCard.tsx
    │   │   │   └── ArtistProfileForm.tsx
    │   │   ├── pages/
    │   │   │   ├── ArtistProfilePage.tsx        # SCREEN 07
    │   │   │   └── EditArtistPage.tsx           # SCREEN 08
    │   │   └── types/artist.types.ts
    │   │
    │   ├── home/
    │   │   ├── api/homeApi.ts
    │   │   ├── components/FeaturedSongs.tsx
    │   │   └── pages/HomePage.tsx               # SCREEN 01
    │   │
    │   ├── music/
    │   │   ├── api/
    │   │   │   ├── songApi.ts
    │   │   │   ├── genreApi.ts
    │   │   │   └── uploadApi.ts
    │   │   ├── components/
    │   │   │   ├── SongList.tsx
    │   │   │   ├── SearchBar.tsx
    │   │   │   ├── GenreFilter.tsx
    │   │   │   ├── UploadSongForm.tsx
    │   │   │   ├── AudioPlayer.tsx              # Shared bottom player
    │   │   │   └── PlaybackControls.tsx
    │   │   ├── hooks/
    │   │   │   ├── useSongs.ts
    │   │   │   ├── useUploadSong.ts
    │   │   │   └── useAudioStream.ts
    │   │   ├── store/playerStore.ts
    │   │   ├── pages/
    │   │   │   ├── SearchPage.tsx               # SCREEN 02
    │   │   │   ├── SongDetailPage.tsx           # SCREEN 03
    │   │   │   ├── UploadPage.tsx               # SCREEN 09
    │   │   │   └── MyMusicPage.tsx              # SCREEN 10
    │   │   └── types/song.types.ts
    │   │
    │   ├── library/
    │   │   ├── api/
    │   │   │   ├── playlistApi.ts
    │   │   │   ├── favoriteApi.ts
    │   │   │   └── historyApi.ts
    │   │   ├── components/
    │   │   │   ├── PlaylistCard.tsx
    │   │   │   ├── PlaylistForm.tsx
    │   │   │   ├── AddToPlaylistDialog.tsx
    │   │   │   └── PlaylistQuotaNotice.tsx      # Nâng Premium nếu đã đạt Free cap
    │   │   ├── pages/
    │   │   │   ├── PlaylistsPage.tsx            # SCREEN 11
    │   │   │   ├── PlaylistDetailPage.tsx       # SCREEN 12
    │   │   │   ├── FavoritesPage.tsx            # SCREEN 13
    │   │   │   └── HistoryPage.tsx              # SCREEN 14
    │   │   └── types/library.types.ts
    │   │
    │   ├── subscription/
    │   │   ├── api/subscriptionApi.ts           # plans, my entitlement
    │   │   ├── hooks/useSubscription.ts
    │   │   ├── components/
    │   │   │   ├── PlanCard.tsx
    │   │   │   ├── PremiumComparison.tsx
    │   │   │   └── SubscriptionStatus.tsx
    │   │   ├── pages/
    │   │   │   ├── PricingPage.tsx              # SCREEN 15
    │   │   │   └── SubscriptionPage.tsx         # SCREEN 18
    │   │   └── types/subscription.types.ts
    │   │
    │   ├── payment/
    │   │   ├── api/paymentApi.ts                # create order, query order
    │   │   ├── hooks/usePaymentStatus.ts         # Refetch server status
    │   │   ├── components/
    │   │   │   ├── OrderSummary.tsx
    │   │   │   ├── VNPayPaymentButton.tsx
    │   │   │   └── PaymentStatusPanel.tsx
    │   │   ├── pages/
    │   │   │   ├── CheckoutPage.tsx             # SCREEN 16
    │   │   │   └── PaymentResultPage.tsx        # SCREEN 17
    │   │   └── types/payment.types.ts
    │   │
    │   ├── admin/
    │   │   ├── api/adminApi.ts
    │   │   ├── components/
    │   │   │   ├── DashboardStats.tsx
    │   │   │   ├── PendingSongsTable.tsx
    │   │   │   ├── ModerationDialog.tsx
    │   │   │   └── UsersTable.tsx
    │   │   ├── pages/
    │   │   │   ├── AdminDashboardPage.tsx      # SCREEN 19
    │   │   │   ├── AdminSongsPage.tsx          # SCREEN 20
    │   │   │   └── AdminUsersPage.tsx          # SCREEN 21
    │   │   └── types/admin.types.ts
    │   │
    │   ├── spotify/                             # [BONUS] Metadata
    │   │   ├── api/spotifyApi.ts
    │   │   └── pages/SpotifySearchPage.tsx
    │   └── ai/                                  # [BONUS] AI recommendation
    │       ├── api/aiApi.ts
    │       └── components/AiRecommendations.tsx
    │
    └── tests/
        ├── setup.ts
        ├── mocks/handlers.ts
        ├── auth/GoogleLoginButton.test.tsx
        ├── payment/PaymentResultPage.test.tsx
        └── guards/RoleGuard.test.tsx
~~~

## Danh sách 21 màn hình (đủ yêu cầu >= khoảng 10)

| # | URL đề xuất | Page | Quyền | Đáp ứng |
|---|---|---|---|---|
| 01 | / | HomePage | Public | Music |
| 02 | /search | SearchPage | Public | Music |
| 03 | /songs/:id | SongDetailPage | Theo quyền song | Music |
| 04 | /login | LoginPage | Public | Local/Google OAuth |
| 05 | /register | RegisterPage | Public | Auth |
| 06 | /profile | ProfilePage | Logged in | User |
| 07 | /artists/:id | ArtistProfilePage | Public | Artist |
| 08 | /artist/edit | EditArtistPage | ARTIST | Artist |
| 09 | /upload | UploadPage | USER, ARTIST | Music |
| 10 | /my-music | MyMusicPage | Logged in | Music |
| 11 | /playlists | PlaylistsPage | Logged in | Library |
| 12 | /playlists/:id | PlaylistDetailPage | Owner | Library |
| 13 | /favorites | FavoritesPage | Logged in | Library |
| 14 | /history | HistoryPage | Logged in | Library |
| 15 | /premium | PricingPage | Public | VNPay/Premium |
| 16 | /checkout/:planId | CheckoutPage | Logged in | VNPay |
| 17 | /payment/result | PaymentResultPage | Logged in | VNPay status |
| 18 | /subscription | SubscriptionPage | Logged in | Premium entitlement |
| 19 | /admin | AdminDashboardPage | ADMIN | Dashboard |
| 20 | /admin/songs | AdminSongsPage | ADMIN | Moderation |
| 21 | /admin/users | AdminUsersPage | ADMIN | Role/lock |

Các route này là mục tiêu đầy đủ; có thể triển khai 12-15 page core trước rồi hoàn thiện phần còn lại. Navbar, modal, audio player không được tính trùng thành màn hình độc lập.

## OAuth2 trong Frontend

- GoogleLoginButton dùng redirect đến backend /oauth2/authorization/google. Không lưu Google client secret ở frontend.
- Backend xử lý callback, cấp session và chuyển hướng về FE. FE gọi GET /api/auth/me để nhận trạng thái xác thực.
- Route guard chỉ bảo vệ UX, backend Spring Security luôn kiểm tra authorization thật.
- Session cookie HttpOnly/SameSite/Secure tùy topology; với credentials cross-origin cần CSRF protection, CORS origin cụ thể và HTTPS khi deploy.
- Có thể thêm FacebookLoginButton nếu nhóm muốn, nhưng một provider Google đã đạt rubric "gmail hoặc facebook".

## VNPay trong Frontend

1. User chọn Plan ở PricingPage, tiếp tục CheckoutPage.
2. FE gọi POST /api/payments/vnpay/create, backend tạo order dựa trên server-side plan price.
3. Frontend điều hướng sang paymentUrl do backend trả về.
4. Sau VNPay return, PaymentResultPage chỉ hiển thị "đang xác minh" và GET /api/payments/{orderId}.
5. Chỉ hiển thị SUCCESS/Premium khi backend đã xử lý callback IPN hợp lệ và subscription active.
6. Không tin query params vnp_ResponseCode hoặc success flag phía trình duyệt để nâng quyền.

## Premium entitlement trong UI

- Free: tối đa 5 playlists; Premium: không giới hạn (ví dụ sản phẩm do nhóm chọn).
- Khi đã hết quota, hiển thị PlaylistQuotaNotice và link đến /premium.
- UI chỉ giúp giải thích. Bắt buộc backend dùng EntitlementQuery trước khi tạo playlist.
- Tránh biến PREMIUM thành Role thứ tư; user vẫn là USER/ARTIST/ADMIN.

## RabbitMQ Notification + Spring Email (chỉ Backend)

Frontend **không kết nối RabbitMQ và không gửi SMTP**. Khi đăng ký thành công hoặc VNPay IPN đã xác thực, Backend ghi Notification Outbox; publisher gửi vào RabbitMQ, Consumer dùng **Spring Mail / JavaMailSender** gửi email. Việc gửi mail **bất đồng bộ** nên UI không được cam kết "email đã gửi" chỉ vì đăng ký/thanh toán đã thành công. Có thể hiển thị "Chúng tôi sẽ gửi email xác nhận"; nếu sau này có API delivery status mới hiển thị kết quả thật. Thanh toán và Premium không bị phụ thuộc vào trạng thái SMTP. Xem tài liệu [Sonora_Notification_RabbitMQ_Design.md](Sonora_Notification_RabbitMQ_Design.md).

## API typing / integration

- src/shared/api/httpClient.ts chứa base URL env, credentials và CSRF handler; không hardcode localhost ở feature.
- src/features/*/api/*.ts chứa lời gọi REST riêng theo feature; response types đồng bộ openapi.yaml.
- Có thể sinh TS clients/types từ OpenAPI khi backend contract đã ổn định; hạn chế viết các DTO lệch tên nhau.
- Error/loading/empty states, accessibility, responsive layout, audio player, role guard phải được test.

## Phân công frontend 4 người gắn với backend

1. Auth/User + hồ sơ + Google OAuth UI.
2. Home/Music/Artist + Audio player.
3. Library/Subscription/Pricing + quota.
4. Payment/Checkout/Admin + Layout/Integration.

Cả nhóm dùng chung design tokens, components và API contract; chỉ một owner chính sửa router/shared API conventions để giảm conflict.
