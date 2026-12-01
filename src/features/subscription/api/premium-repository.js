import { createHttpClient } from '../../../shared/api/http-client.js';
import { demoPlans } from './demo-plans.js';
const clone = (value) => structuredClone(value);
const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
export const freeSubscription = () => ({ status: 'FREE', planId: null, planName: 'Gói miễn phí', expiresAt: null, autoRenew: false, playlistLimit: 5 });
export function normalizeSubscription(value) {
    // Artist benefits are granted by approval, without a paid plan or expiry.
    if (value?.tier === 'ARTIST') return { status: 'ACTIVE', tier: 'ARTIST', planId: null, planName: 'Sonora Artist', expiresAt: null, autoRenew: false, playlistLimit: null };
    if (value?.tier === 'FREE') return freeSubscription();
    if (value?.tier === 'PREMIUM') {
        const expiresAt = value.premiumUntil ?? value.expiresAt;
        if (!Number.isFinite(Date.parse(expiresAt))) throw new Error('Gói đang dùng thiếu thời hạn.');
        if (Date.parse(expiresAt) <= Date.now()) return { ...freeSubscription(), status: 'EXPIRED', expiresAt };
        // This endpoint confirms benefits, not which payment order activated them.
        return { status: 'ACTIVE', tier: 'PREMIUM', planId: null, planName: 'Sonora Premium', expiresAt, autoRenew: value.autoRenew === true, playlistLimit: null };
    }
    if (!value || !['FREE', 'ACTIVE', 'EXPIRED'].includes(value.status)) throw new Error('Thông tin gói không hợp lệ.');
    if (value.status !== 'ACTIVE') return { ...freeSubscription(), status: value.status, expiresAt: Number.isFinite(Date.parse(value.expiresAt)) ? value.expiresAt : null, playlistLimit: Number.isSafeInteger(value.playlistLimit) && value.playlistLimit >= 0 ? value.playlistLimit : 5 };
    if (value.planId == null || !validId(String(value.planId)) || !Number.isFinite(Date.parse(value.expiresAt))) throw new Error('Gói đang dùng thiếu thời hạn hoặc mã gói.');
    if (Date.parse(value.expiresAt) <= Date.now()) return { ...freeSubscription(), status: 'EXPIRED', expiresAt: value.expiresAt };
    return { status: 'ACTIVE', planId: String(value.planId), planName: typeof value.planName === 'string' ? value.planName : 'Premium', expiresAt: value.expiresAt, autoRenew: value.autoRenew === true, playlistLimit: null };
}
export function normalizePlans(value) {
    if (!Array.isArray(value)) throw new Error('Danh sách gói không hợp lệ.');
    const ids = new Set();
    return value.map((plan) => {
        if (!plan || plan.id == null) throw new Error('Gói dịch vụ thiếu mã gói.');
        const id = String(plan.id);
        if (!validId(id) || ids.has(id) || typeof plan.name !== 'string' || !plan.name.trim() || !Number.isSafeInteger(plan.amount) || plan.amount <= 0 || plan.currency !== 'VND' || !Number.isInteger(plan.periodDays) || plan.periodDays <= 0) throw new Error('Gói dịch vụ thiếu thông tin hợp lệ.');
        ids.add(id); return { ...plan, id, description: typeof plan.description === 'string' ? plan.description : '', periodLabel: typeof plan.periodLabel === 'string' ? plan.periodLabel : `${plan.periodDays} ngày` };
    });
}
export function normalizeOrder(value) {
    if (!value || value.id == null || value.planId == null || !validId(String(value.id)) || !validId(String(value.planId)) || !['PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(value.status) || !Number.isSafeInteger(value.amount) || value.amount <= 0 || value.currency !== 'VND' || !Number.isFinite(Date.parse(value.createdAt))) throw new Error('Thông tin giao dịch không hợp lệ.');
    return { ...value, id: String(value.id), planId: String(value.planId), planName: typeof value.planName === 'string' ? value.planName : 'Premium' };
}
export function verifiedPaymentState(order, subscription, spring = false) {
    if (spring) return order.status;
    if (order.status === 'SUCCESS') return order.entitlementApplied === true && subscription.status === 'ACTIVE' && subscription.planId === order.planId ? 'SUCCESS' : 'ACTIVATING';
    return order.status;
}
function normalizeSpringOrder(value) {
    return normalizeOrder({
        id: value?.orderRef, planId: value?.planId, amount: value?.amountVnd, currency: value?.currency,
        status: value?.status === 'CANCELED' ? 'CANCELLED' : value?.status,
        createdAt: value?.createdAt, expiresAt: value?.expiresAt, provider: value?.provider
    });
}
export function validatePaymentUrl(value, allowedHosts = []) {
    let url;
    try { url = new URL(value); } catch { throw new Error('Máy chủ chưa cung cấp địa chỉ thanh toán hợp lệ.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !allowedHosts.includes(url.hostname)) throw new Error('Địa chỉ thanh toán không thuộc cổng được cấu hình.');
    return url.href;
}
export function createPremiumRepository(config = {}, { storage, fetcher, now = () => new Date() } = {}) {
    const mode = config.mode || 'demo';
    const spring = mode === 'api' && config.apiContract === 'spring';
    if (!['demo', 'api'].includes(mode)) throw new Error('Chế độ Premium không hợp lệ.');
    const request = createHttpClient({ baseUrl: config.apiBase || '/api', fetcher, csrfToken: config.csrfToken, csrfHeader: config.csrfHeader, onUnauthorized: config.onUnauthorized });
    const key = config.userId ? `sonora.premium.demo.v1.${config.userId}` : 'sonora.premium.demo.v1';
    let state = { subscription: freeSubscription(), orders: [] };
    if (mode === 'demo') {
        try {
            const saved = JSON.parse(storage?.getItem(key));
            if (saved) state = { subscription: normalizeSubscription(saved.subscription), orders: Array.isArray(saved.orders) ? saved.orders.map(normalizeOrder).slice(0, 100) : [] };
        } catch { /* Invalid demo data starts fresh, never affects API mode. */ }
    }
    const save = (next) => {
        if (!storage) throw new Error('Trình duyệt không cho phép lưu giao dịch minh họa.');
        try { storage.setItem(key, JSON.stringify(next)); } catch { throw new Error('Chưa lưu được giao dịch minh họa. Kiểm tra quyền lưu và thử lại.'); }
        state = next;
    };
    return {
        mode, spring,
        async getPermissions() { return request('/permissions'); },
        async getSubscriptionHistory() { return request('/subscriptions/me/history?page=0&size=20'); },
        async getTransactions(orderId) {
            if (!validId(orderId)) throw new Error('Mã giao dịch không hợp lệ.');
            return request(`/payments/${encodeURIComponent(orderId)}/transactions`);
        },
        async getPlans() {
            if (spring) {
                const plans = await request('/plans');
                return normalizePlans(plans.filter(plan => plan.code !== 'FREE').map(plan => ({
                    ...plan, amount: plan.priceVnd, periodDays: plan.durationDays
                })));
            }
            return normalizePlans(mode === 'api' ? await request('/subscriptions/plans') : demoPlans);
        },
        async getSubscription() {
            const value = mode === 'api' ? await request('/subscriptions/me') : state.subscription;
            return normalizeSubscription(spring ? {...value, autoRenew: false} : value);
        },
        async getOrders() {
            const orders = mode === 'api' ? await request('/payments') : state.orders;
            if (!Array.isArray(orders)) throw new Error('Lịch sử giao dịch không hợp lệ.');
            return orders.map(spring ? normalizeSpringOrder : normalizeOrder).sort((a,b) => Date.parse(b.createdAt)-Date.parse(a.createdAt));
        },
        async createCheckout(planId, requestId, planCode) {
            if (!validId(planId) || !validId(requestId)) throw new Error('Yêu cầu thanh toán không hợp lệ.');
            if (spring) {
                if (!validId(planCode) || requestId.length < 8 || requestId.length > 80) throw new Error('Yêu cầu thanh toán không hợp lệ.');
                const value = await request('/payments/create', {method: 'POST', body: {planCode}, headers: {'Idempotency-Key': requestId}});
                const order = normalizeSpringOrder(value);
                if (order.planId !== planId || order.provider !== 'VNPAY') throw new Error('Giao dịch không khớp với gói hoặc cổng thanh toán đã chọn.');
                const canRedirect = order.status === 'PENDING' && value.checkoutMethod === 'GET';
                const hosts = config.paymentHosts || ['sandbox.vnpayment.vn'];
                return {order, paymentUrl: canRedirect ? validatePaymentUrl(value.paymentUrl, hosts) : null};
            }
            if (mode === 'api') {
                const value = await request('/payments/vnpay/create', { method: 'POST', body: { planId }, headers: { 'Idempotency-Key': requestId } });
                const order = normalizeOrder(value?.order);
                if (order.planId !== planId) throw new Error('Giao dịch không khớp với gói đang chọn.');
                return { order, paymentUrl: order.status === 'PENDING' ? validatePaymentUrl(value.paymentUrl, config.paymentHosts || []) : null };
            }
            const existing = state.orders.find((order) => order.requestId === requestId);
            if (existing) {
                if (existing.planId !== planId) throw new Error('Yêu cầu này đã được dùng cho một gói khác.');
                return { order: clone(existing), paymentUrl: null };
            }
            const plan = demoPlans.find((plan) => plan.id === planId);
            if (!plan) throw new Error('Gói này không còn khả dụng.');
            const order = { id: `demo-${crypto.randomUUID()}`, requestId, planId, planName: plan.name, amount: plan.amount, currency: 'VND', status: 'PENDING', createdAt: now().toISOString() };
            save({ ...state, orders: [order, ...state.orders].slice(0, 100) });
            return { order: clone(order), paymentUrl: null };
        },
        async getOrder(id) {
            if (!validId(id)) throw new Error('Mã giao dịch không hợp lệ.');
            const order = mode === 'api' ? await request(`/payments/${encodeURIComponent(id)}`) : state.orders.find((item) => item.id === id);
            const result = spring ? normalizeSpringOrder(order) : normalizeOrder(order);
            if (result.id !== id) throw new Error('Giao dịch trả về không khớp yêu cầu.');
            return result;
        },
        async cancelRenewal() {
            if (mode === 'api') return normalizeSubscription(await request('/subscriptions/cancel', { method: 'POST', body: {} }));
            const subscription = { ...normalizeSubscription(state.subscription), autoRenew: false };
            save({ ...state, subscription }); return clone(subscription);
        },
        async simulate(id, status) {
            if (mode !== 'demo') throw new Error('Không cho phép mô phỏng trong chế độ API.');
            if (!['PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(status)) throw new Error('Trạng thái mô phỏng không hợp lệ.');
            const next = clone(state); const order = next.orders.find((item) => item.id === id);
            if (!order) throw new Error('Không tìm thấy giao dịch minh họa.');
            // Settled demo transactions are immutable; another scenario starts a new order.
            if (order.status !== 'PENDING') throw new Error('Giao dịch đã kết thúc. Tạo giao dịch mới để thử trạng thái khác.');
            order.status = status;
            if (status === 'SUCCESS') {
                order.entitlementApplied = true;
                const plan = demoPlans.find((plan) => plan.id === order.planId);
                const base = Math.max(Date.parse(next.subscription.expiresAt) || 0, now().getTime());
                next.subscription = { status: 'ACTIVE', planId: plan.id, planName: plan.name, autoRenew: false, playlistLimit: null, expiresAt: new Date(base + plan.periodDays * 86400000).toISOString() };
            }
            save(next); return clone(order);
        }
    };
}
