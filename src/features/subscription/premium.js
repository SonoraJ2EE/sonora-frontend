import { createPremiumRepository, verifiedPaymentState, normalizeSubscription, freeSubscription } from './api/premium-repository.js';
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const money = (amount) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
const date = (value) => value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const stateLabel = { PENDING: 'Chờ xác minh', SUCCESS: 'Thành công', FAILED: 'Thất bại', CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn', ACTIVATING: 'Đang kích hoạt' };
const routes = new Set(['premium', 'checkout', 'payment-result', 'subscription']);
export function createPremiumFeature({ config, storage, sessionStorage, navigate, showToast, onSubscriptionChanged, getUser = () => true }) {
    const repository = createPremiumRepository(config, { storage });
    const $ = (selector) => document.querySelector(selector);
    const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
    const icons = () => window.lucide?.createIcons();
    const isArtist = () => getUser()?.role === 'ARTIST' || subscription?.tier === 'ARTIST';
    let generation = 0;
    let timer;
    let route = '';
    let routeId = '';
    let subscription = null;
    let currentOrder = null;
    let checkoutPlan = null;
    let busy = false;
    let cancelling = false;
    let pollCount = 0;
    let resultKey = '';
    const requestIds = new Map();
    const orderRefs = new Map();
    const root = () => $(`[data-premium-content="${route}"]`);
    const notice = () => repository.mode === 'demo' ? '<p class="premium-demo-notice">Bản xem trước · Giá và giao dịch minh họa, không thu tiền và không cấp quyền trên máy chủ.</p>' : '';
    const updateSubscription = (next) => { subscription = next; onSubscriptionChanged(next, repository.mode === 'demo'); };
    const setContent = (html) => { const container = root(); if (container) { container.innerHTML = html; icons(); } };
    const loading = () => setContent('<div class="empty-state" role="status"><h2>Đang tải thông tin…</h2><p>Chờ một chút nhé.</p></div>');
    const errorView = (message) => setContent(`<div class="empty-state" role="alert">${icon('circle-alert')}<h2>Chưa lấy được thông tin</h2><p>${escapeHtml(message)}</p><button class="button button-primary" type="button" data-premium-action="retry">Thử lại</button><a class="text-link" href="#premium" data-view-link="premium">Về các gói Premium</a></div>`);
    const getRequestId = (planId) => {
        const key = `sonora.payment.attempt.${planId}`;
        if (!requestIds.has(planId)) {
            let saved; try { saved = sessionStorage?.getItem(key); } catch { /* Use memory if session storage is blocked. */ }
            const validKey = repository.spring ? /^[a-zA-Z0-9_-]{8,80}$/ : /^[a-zA-Z0-9_-]{1,100}$/;
            requestIds.set(planId, saved && validKey.test(saved) ? saved : crypto.randomUUID());
            try { sessionStorage?.setItem(key, requestIds.get(planId)); } catch { /* In-memory replay protection remains available. */ }
        }
        return requestIds.get(planId);
    };
    const rememberOrder = ({planId, id}) => {
        orderRefs.set(planId, id);
        try { sessionStorage?.setItem(`sonora.payment.order.${planId}`, id); } catch { /* Use memory if storage is blocked. */ }
    };
    const clearAttempt = ({planId, id}) => {
        let storedOrder = orderRefs.get(planId);
        try { storedOrder ||= sessionStorage?.getItem(`sonora.payment.order.${planId}`); } catch { /* Use memory if storage is blocked. */ }
        if (repository.spring && storedOrder !== id) return;
        requestIds.delete(planId);
        orderRefs.delete(planId);
        try {
            sessionStorage?.removeItem(`sonora.payment.attempt.${planId}`);
            sessionStorage?.removeItem(`sonora.payment.order.${planId}`);
        } catch { /* Storage may be blocked. */ }
    };
    const renderPlans = (plans) => {
        setContent(`${notice()}<div class="section-heading"><div><h2>Chọn nhịp riêng của bạn</h2><p class="section-caption">Một lần thanh toán cho thời hạn đã chọn. Không tự động gia hạn với VNPay.</p></div></div><div class="pricing-grid"><article class="plan-card free-plan"><p class="eyebrow">DÀNH CHO MỌI NGƯỜI</p><h2>Sonora Free</h2><p class="plan-price">0 ₫ <small>/ không giới hạn thời gian</small></p><p>Bắt đầu với những giai điệu bạn thích.</p><ul><li>Tạo tối đa 5 playlist</li><li>Lưu trữ tổng cộng 60 phút âm thanh</li><li>Khám phá tuyển chọn của Sonora</li></ul><a class="button button-outline" href="#library" data-view-link="library">Về thư viện</a></article>${plans.map((plan) => `<article class="plan-card ${plan.featured ? 'plan-featured' : ''}">${plan.featured ? '<span class="plan-badge">Lựa chọn linh hoạt</span>' : ''}<p class="eyebrow">SONORA PREMIUM</p><h2>${escapeHtml(plan.name)}</h2><p class="plan-price">${money(plan.amount)} <small>/ ${escapeHtml(plan.periodLabel)}</small></p><p>${escapeHtml(plan.description)}</p><ul><li>Playlist không giới hạn</li><li>Lưu trữ tổng cộng 180 phút âm thanh</li><li>Thống kê hằng ngày và top bài hát của mình</li><li>Quản lý thời hạn và giao dịch tại một nơi</li></ul>${isArtist() ? '<p class="section-caption">Đã bao gồm miễn phí trong ARTIST.</p>' : `<a class="button ${plan.featured ? 'button-primary' : 'button-outline'}" href="#checkout/${escapeHtml(plan.id)}" data-view-link="checkout/${escapeHtml(plan.id)}">${subscription?.status === 'ACTIVE' ? 'Gia hạn gói' : 'Chọn gói này'} ${icon('arrow-right')}</a>`}</article>`).join('')}</div>${!plans.length ? '<p class="empty-state">Chưa có gói Premium khả dụng. Bạn vẫn có thể sử dụng gói miễn phí.</p>' : ''}<section class="premium-faq surface-panel"><h2>Trước khi nâng cấp</h2><details><summary>Premium thay đổi quyền nghệ sĩ hay quản trị không?</summary><p>Mua Premium không cấp quyền ARTIST hay quản trị. ARTIST cần quản trị viên phê duyệt và đã bao gồm quyền lợi Premium miễn phí.</p></details><details><summary>Thanh toán qua đâu?</summary><p>Bạn kiểm tra gói tại Sonora, sau đó được chuyển sang cổng VNPay do máy chủ cung cấp. Sonora không yêu cầu nhập thông tin thẻ trên trang này.</p></details><details><summary>Khi nào gói được kích hoạt?</summary><p>Sau khi máy chủ xác minh giao dịch và xác nhận quyền lợi. Nếu đang xử lý, bạn có thể kiểm tra lại trong Gói đang dùng.</p></details></section>`);
    };
    const renderPermissionLimits = permissions => {
        const rows = document.querySelectorAll('.rights-table tbody tr:not(.rights-group)');
        for (const [column, tier] of ['FREE','PREMIUM','ARTIST'].entries()) {
            const rights = permissions.find(item => item.tier === tier);
            if (!rights) continue;
            const values = [
                rights.playlistLimit === null ? 'Không giới hạn' : `${rights.playlistLimit} playlist`,
                `${Math.floor(rights.uploadLimitSeconds / 60)} phút`, 'Có',
                rights.canUploadPrivate && rights.canUploadPublic, 'Có', rights.requiresPublicModeration ? 'Bắt buộc' : 'Không',
                rights.canViewTotalPlays, rights.canViewDailyStats, rights.canViewTopTracks,
                rights.canManageArtistProfile, rights.canManageAlbums, rights.canPinSongs
            ];
            values.forEach((value, index) => {
                const cell = rows[index]?.cells[column + 1];
                if (!cell) return;
                cell.textContent = typeof value === 'boolean' ? (value ? 'Có' : 'Không') : value;
                cell.classList.toggle('rights-unavailable', value === false);
            });
        }
    };
    const renderCheckout = (plan) => {
        if (isArtist()) {
            setContent(`<section class="surface-panel"><h2>ARTIST đã bao gồm Premium miễn phí</h2><p>Bạn có 600 phút lưu trữ âm thanh, playlist không giới hạn và thống kê nâng cao. Không cần mua thêm Premium.</p><a class="button button-outline" href="#subscription" data-view-link="subscription">Xem quyền lợi của bạn</a></section>`);
            return;
        }
        checkoutPlan = plan;
        setContent(`${notice()}<div class="checkout-grid"><section class="surface-panel"><p class="eyebrow">PHƯƠNG THỨC THANH TOÁN</p><div class="payment-method">${icon('shield-check')}<div><h2>VNPay</h2><p>Hoàn tất thanh toán tại cổng thanh toán.</p></div></div><ul class="checkout-steps"><li>Kiểm tra gói và số tiền ở bên cạnh.</li><li>Tiếp tục sang cổng VNPay để thanh toán.</li><li>Quay lại Sonora để xem trạng thái xác minh.</li></ul><form id="premium-checkout-form"><label class="checkout-consent"><input id="checkout-consent" type="checkbox" required><span>Tôi đã kiểm tra gói, thời hạn và tổng tiền; đồng ý tiếp tục thanh toán.</span></label><p class="field-error" id="checkout-error" role="alert" hidden></p><button class="button button-primary" type="submit">${repository.mode === 'demo' ? 'Tạo giao dịch minh họa' : 'Tiếp tục đến VNPay'} ${icon('arrow-up-right')}</button></form><p class="section-caption">Bạn có thể xem lại trạng thái trong lịch sử giao dịch sau khi thanh toán.</p></section><aside class="order-summary surface-panel"><p class="eyebrow">GÓI ĐÃ CHỌN</p><h2>${escapeHtml(plan.name)}</h2><dl><div><dt>Thời hạn</dt><dd>${escapeHtml(plan.periodLabel)}</dd></div><div><dt>Thanh toán</dt><dd>Một lần</dd></div><div><dt>Tổng tiền</dt><dd class="summary-total">${money(plan.amount)}</dd></div></dl><p class="section-caption">Giữ lại mã giao dịch để kiểm tra trạng thái khi cần.</p><a class="text-link" href="#premium" data-view-link="premium">Đổi gói ${icon('arrow-right')}</a></aside></div>`);
    };
    const renderResult = (order, state, exhausted = false) => {
        const labels = {
            PENDING: ['clock-3', 'Đang xác minh thanh toán', 'Sonora chưa nhận được xác nhận cuối cùng. Bạn có thể kiểm tra lại; không cần thanh toán thêm lần nữa.'],
            ACTIVATING: ['hourglass', 'Đang cập nhật quyền lợi', 'Giao dịch đã được ghi nhận. Premium sẽ hiển thị khi máy chủ xác nhận gói đã được kích hoạt.'],
            SUCCESS: repository.spring
                ? ['circle-check', 'Thanh toán thành công', 'Máy chủ đã xác nhận giao dịch. Xem gói đang dùng để kiểm tra quyền lợi và thời hạn hiện tại.']
                : ['circle-check', 'Gói Premium đã sẵn sàng', repository.mode === 'demo' ? 'Giao dịch minh họa đã hoàn tất. Gói Premium chỉ có hiệu lực trong bản xem trước này.' : 'Máy chủ đã xác nhận giao dịch và gói đang hoạt động.'],
            FAILED: ['circle-x', 'Thanh toán chưa thành công', 'Giao dịch chưa hoàn tất. Kiểm tra thông tin thanh toán hoặc tạo giao dịch mới khi bạn muốn thử lại.'],
            CANCELLED: ['circle-minus', 'Giao dịch đã được hủy', 'Bạn có thể quay lại chọn gói và tiếp tục bất cứ lúc nào.'],
            EXPIRED: ['timer-off', 'Giao dịch đã hết hạn', 'Liên kết thanh toán này không còn sử dụng được. Chọn gói để tạo giao dịch mới.']
        };
        const [glyph, title, description] = labels[state];
        const pending = ['PENDING', 'ACTIVATING'].includes(state);
        const resultLinks = state === 'EXPIRED' && repository.spring
            ? '<button class="button button-outline" type="button" data-premium-action="retry">Kiểm tra lại giao dịch</button>'
            : '';
        setContent(`${notice()}<section class="payment-result-card surface-panel result-${state.toLowerCase()}"><div class="result-symbol">${icon(glyph)}</div><p class="eyebrow">${repository.mode === 'demo' ? 'KẾT QUẢ MINH HỌA' : 'TRẠNG THÁI TỪ MÁY CHỦ'}</p><h2>${title}</h2><p>${description}</p><dl class="result-meta"><div><dt>Mã giao dịch</dt><dd>${escapeHtml(order.id)}</dd></div><div><dt>Gói</dt><dd>${escapeHtml(order.planName)}</dd></div><div><dt>Số tiền</dt><dd>${money(order.amount)}</dd></div><div><dt>Tạo lúc</dt><dd>${date(order.createdAt)}</dd></div></dl>${pending ? `<p class="section-caption">${exhausted ? 'Chưa có kết quả mới. Nhấn kiểm tra lại khi bạn sẵn sàng.' : repository.mode === 'demo' ? 'Chọn một trạng thái minh họa bên dưới để xem giao diện.' : 'Trang sẽ tự kiểm tra lại trong thời gian ngắn.'}</p><button class="button button-primary" type="button" data-premium-action="retry">Kiểm tra lại</button>` : `<a class="button button-primary" href="#${state === 'SUCCESS' ? 'subscription' : `checkout/${escapeHtml(order.planId)}`}" data-view-link="${state === 'SUCCESS' ? 'subscription' : `checkout/${escapeHtml(order.planId)}`}">${state === 'SUCCESS' ? 'Xem gói đang dùng' : 'Chọn lại và thử lại'}</a>`}${resultLinks}<a class="text-link" href="#subscription" data-view-link="subscription">Gói đang dùng và lịch sử giao dịch</a></section>${repository.mode === 'demo' && order.status === 'PENDING' ? `<section class="demo-scenarios surface-panel"><h2>Thử các trạng thái giao diện</h2><p class="section-caption">Chỉ áp dụng cho giao dịch minh họa này. Không gửi yêu cầu đến VNPay.</p><div class="detail-actions"><button class="button button-outline" data-premium-action="simulate" data-status="SUCCESS">Thành công minh họa</button><button class="button button-outline" data-premium-action="simulate" data-status="FAILED">Thất bại</button><button class="button button-outline" data-premium-action="simulate" data-status="CANCELLED">Hủy</button><button class="button button-outline" data-premium-action="simulate" data-status="EXPIRED">Hết hạn</button></div></section>` : ''}`);
    };
    const renderSubscription = (value, orders) => {
        const artist = isArtist();
        const active = artist || value.status === 'ACTIVE';
        const playlistLimit = active ? 'Không giới hạn' : `${value.playlistLimit} playlist`;
        setContent(`${notice()}<div class="subscription-grid"><section class="subscription-card surface-panel"><p class="eyebrow">GÓI ĐANG DÙNG</p><h2>${artist ? 'Sonora Artist' : active ? escapeHtml(value.planName) : value.status === 'EXPIRED' ? 'Premium đã hết hạn' : 'Sonora Free'}</h2><span class="status-pill">${artist ? 'ARTIST · Bao gồm Premium miễn phí' : active ? 'Đang hoạt động' : 'USER · Miễn phí'}</span><dl><div><dt>Quyền tạo playlist</dt><dd>${playlistLimit}</dd></div><div><dt>Tổng âm thanh được lưu</dt><dd>${artist ? 600 : active ? 180 : 60} phút</dd></div>${!artist && value.expiresAt ? `<div><dt>${active ? 'Có hiệu lực đến' : 'Đã hết hạn lúc'}</dt><dd>${date(value.expiresAt)}</dd></div>` : ''}<div><dt>Gia hạn tự động</dt><dd>${artist ? 'Không cần mua gói' : value.autoRenew ? 'Đang bật' : 'Không tự động gia hạn'}</dd></div></dl><div class="detail-actions"><a class="button button-primary" href="#premium" data-view-link="premium">${artist ? 'So sánh quyền lợi' : active ? 'Xem gói gia hạn' : 'Khám phá Premium'}</a>${!artist && active && value.autoRenew ? '<button class="button button-outline" type="button" data-premium-action="cancel-renewal">Tắt gia hạn</button>' : ''}</div><p class="section-caption">${artist ? 'Quyền nghệ sĩ đã bao gồm Premium miễn phí, không có gói Artist Premium.' : 'Khi Premium hết hạn, bài hát và playlist hiện có được giữ lại. Nếu vượt 5 playlist hoặc 60 phút âm thanh, bạn cần giảm nội dung hoặc gia hạn để tạo thêm trong hạn mức tương ứng.'}</p></section><section class="surface-panel"><h2>Quyền lợi của bạn</h2><ul class="subscription-benefits"><li>${icon('check')}Lưu bài hát, album và theo dõi nghệ sĩ</li><li>${icon('check')}Tạo ${active ? 'playlist không giới hạn' : `tối đa ${value.playlistLimit} playlist`}</li><li>${icon('check')}Xem tổng lượt nghe bài hát của mình</li>${active ? `<li>${icon('check')}Thống kê hằng ngày và top bài hát của mình</li>` : ''}${artist ? `<li>${icon('check')}Trang nghệ sĩ, album / EP và ghim bài hát</li>` : ''}</ul><a class="text-link" href="#library" data-view-link="library">Mở thư viện ${icon('arrow-right')}</a></section></div><section class="section-block" aria-labelledby="payment-history-title"><div class="section-heading"><h2 id="payment-history-title">Lịch sử giao dịch</h2><button class="button button-outline" type="button" data-premium-action="retry">Làm mới</button></div>${orders.length ? `<div class="payment-history">${orders.map((order) => `<a class="payment-history-row" href="#payment-result/${escapeHtml(order.id)}" data-view-link="payment-result/${escapeHtml(order.id)}"><span><strong>${escapeHtml(order.planName)}</strong><small>${date(order.createdAt)} · ${escapeHtml(order.id)}</small></span><strong>${money(order.amount)}</strong><span class="payment-status status-${order.status.toLowerCase()}">${stateLabel[order.status]}</span>${icon('arrow-up-right')}</a>`).join('')}</div>` : '<div class="empty-state"><h3>Chưa có giao dịch nào</h3><p>Khi chọn mua một gói, bạn có thể theo dõi giao dịch tại đây.</p><a class="button button-outline" href="#premium" data-view-link="premium">Xem các gói Premium</a></div>'}</section>`);
    };
    const enter = async (nextRoute, id = '', silent = false) => {
        const token = ++generation; clearTimeout(timer); route = nextRoute; routeId = id; busy = false; checkoutPlan = null; currentOrder = null;
        if (!routes.has(route)) return;
        if (!silent) loading();
        try {
            if (route === 'premium') {
                const [plans, value] = await Promise.all([repository.getPlans(), getUser() ? repository.getSubscription() : Promise.resolve(freeSubscription())]);
                if (token !== generation) return; updateSubscription(value); renderPlans(plans);
                if (repository.spring) {
                    const permissions = await repository.getPermissions().catch(() => null);
                    if (permissions && token === generation) renderPermissionLimits(permissions);
                }
            } else if (route === 'checkout') {
                const plans = await repository.getPlans();
                if (token !== generation) return;
                const plan = plans.find((plan) => plan.id === id);
                if (!plan) { errorView('Chưa chọn gói hoặc gói này không còn khả dụng. Về các gói Premium để chọn lại.'); return; }
                getRequestId(plan.id); renderCheckout(plan);
            } else if (route === 'subscription') {
                const [value, orders] = await Promise.all([repository.getSubscription(), repository.getOrders()]);
                if (token !== generation) return; updateSubscription(value); renderSubscription(value, orders);
                if (repository.spring) {
                    const periods = await repository.getSubscriptionHistory().catch(() => null);
                    if (periods?.length && token === generation) root()?.insertAdjacentHTML('beforeend', `<section class="section-block surface-panel"><h2>Lịch sử các kỳ Premium</h2><ul>${periods.map(period => `<li>${date(period.startsAt)} – ${date(period.endsAt)} · ${escapeHtml(period.status)}</li>`).join('')}</ul></section>`);
                }
            } else {
                const params = new URLSearchParams(location.search);
                const orderId = id || params.get('orderRef') || params.get('orderId');
                if (!orderId) { errorView('Chưa có mã giao dịch để tra cứu. Không thể xác nhận kết quả từ thông tin trên URL.'); return; }
                const order = await repository.getOrder(orderId);
                const value = !repository.spring || order.status === 'SUCCESS'
                    ? await repository.getSubscription().catch(error => { if (!repository.spring) throw error; return null; })
                    : null;
                if (token !== generation) return;
                currentOrder = order;
                if (value) updateSubscription(value);
                const state = verifiedPaymentState(order, value, repository.spring);
                if (order.status !== 'PENDING') clearAttempt(order);
                const nextKey = JSON.stringify([order, state, pollCount >= 20]);
                if (!silent || nextKey !== resultKey) {
                    const focused = document.activeElement;
                    const restore = focused?.dataset.premiumAction;
                    renderResult(order, state, pollCount >= 20);
                    if (restore && !focused.isConnected) root()?.querySelector(`[data-premium-action="${restore}"]`)?.focus({ preventScroll: true });
                    resultKey = nextKey;
                }
                if (repository.mode === 'api' && ['PENDING', 'ACTIVATING'].includes(state) && pollCount < 20) timer = setTimeout(() => { pollCount += 1; enter('payment-result', order.id, true); }, repository.spring ? 5000 : 3000);
                if (repository.spring && order.status !== 'PENDING') {
                    const transactions = await repository.getTransactions(order.id).catch(() => null);
                    if (transactions?.length && token === generation) root()?.insertAdjacentHTML('beforeend', `<section class="section-block surface-panel"><h2>Giao dịch đã ghi nhận</h2><ul>${transactions.map(item => `<li>${escapeHtml(item.provider)} · ${escapeHtml(item.status)} · ${money(item.amountVnd)} · ${date(item.verifiedAt)}</li>`).join('')}</ul></section>`);
                }
            }
        } catch (error) { if (token === generation) errorView(error.message || 'Vui lòng thử lại sau.'); }
    };
    document.addEventListener('submit', async (event) => {
        if (event.target.id !== 'premium-checkout-form') return;
        event.preventDefault();
        if (busy || !checkoutPlan || !event.target.reportValidity()) return;
        const token = generation; const plan = checkoutPlan; busy = true;
        const button = event.target.querySelector('button[type=submit]'); const error = $('#checkout-error');
        button.disabled = true; button.textContent = 'Đang tạo giao dịch…'; error.hidden = true;
        try {
            const result = await repository.createCheckout(plan.id, getRequestId(plan.id), plan.code);
            if (repository.spring) rememberOrder(result.order);
            if (token !== generation) { showToast('Giao dịch đã được tạo. Bạn có thể xem lại trong Gói đang dùng.'); return; }
            if (result.order.amount !== plan.amount) throw new Error('Giá gói đã thay đổi. Quay lại các gói Premium để kiểm tra giá mới trước khi tiếp tục.');
            if (result.paymentUrl) window.location.assign(result.paymentUrl);
            else navigate(`payment-result/${result.order.id}`);
        } catch (reason) {
            if (token === generation) { error.textContent = `${reason.message} Nếu đã bị trừ tiền, hãy kiểm tra lịch sử giao dịch trước khi thử lại.`; error.hidden = false; }
        } finally {
            if (token === generation) { busy = false; button.disabled = false; button.textContent = repository.mode === 'demo' ? 'Tạo giao dịch minh họa' : 'Tiếp tục đến VNPay'; }
        }
    });
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-premium-action]');
        if (!button || button.disabled) return;
        const action = button.dataset.premiumAction;
        if (action === 'show-plans') {
            root()?.scrollIntoView({ behavior: 'instant', block: 'start' });
            const heading = root()?.querySelector('h2');
            heading?.setAttribute('tabindex', '-1');
            heading?.focus({ preventScroll: true });
        }
        if (action === 'retry') { pollCount = 0; enter(route, routeId); }
        if (action === 'cancel-renewal') { $('#cancel-renewal-error').hidden = true; $('#cancel-renewal-modal').showModal(); }
        if (action === 'confirm-cancel') {
            if (cancelling) return;
            cancelling = true; button.disabled = true;
            try { updateSubscription(await repository.cancelRenewal()); $('#cancel-renewal-modal').close(); showToast('Đã tắt gia hạn tự động.'); if (route === 'subscription') enter(route); }
            catch (error) { $('#cancel-renewal-error').textContent = error.message; $('#cancel-renewal-error').hidden = false; }
            finally { cancelling = false; button.disabled = false; }
        }
        if (action === 'simulate' && currentOrder && repository.mode === 'demo' && !busy) {
            busy = true; button.disabled = true; const token = generation;
            try {
                await repository.simulate(currentOrder.id, button.dataset.status);
                if (token === generation) {
                    await enter(route, currentOrder.id);
                    window.scrollTo({ top: 0, behavior: 'instant' });
                }
            }
            catch (error) { showToast(error.message); }
            finally { if (token === generation) { busy = false; button.disabled = false; } }
        }
    });
    return {
        enter(nextRoute, id) { if (nextRoute !== route || id !== routeId) pollCount = 0; return enter(nextRoute, id); },
        async init() { const token = generation; try { const value = await repository.getSubscription(); if (token === generation) updateSubscription(value); } catch { /* Premium routes show their own recoverable errors. */ } },
        playlistLimit() { return isArtist() ? null : subscription ? normalizeSubscription(subscription).playlistLimit : null; }
    };
}
