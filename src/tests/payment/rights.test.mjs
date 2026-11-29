import test from 'node:test';
import assert from 'node:assert/strict';
import { createPremiumFeature } from '../../features/subscription/premium.js';

// Exercise the rendered benefits and purchase controls with real repositories.
async function withFeature(role, subscription, run) {
    const previousDocument = globalThis.document;
    const previousWindow = globalThis.window;
    const container = { innerHTML: '' };
    globalThis.document = { querySelector: () => container, addEventListener() {} };
    globalThis.window = {};
    const data = new Map();
    if (subscription) data.set('sonora.premium.demo.v1', JSON.stringify({ subscription, orders: [] }));
    const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
    const feature = createPremiumFeature({ config: {}, storage, getUser: () => ({ role }), onSubscriptionChanged() {} });
    try { await run(feature, container); }
    finally { globalThis.document = previousDocument; globalThis.window = previousWindow; }
}

test('Artist gets included benefits with a free subscription and no paid checkout controls', async () => {
    await withFeature('ARTIST', null, async (feature, container) => {
        await feature.enter('subscription');
        assert.match(container.innerHTML, /Sonora Artist/);
        assert.match(container.innerHTML, /600 phút/);
        assert.match(container.innerHTML, /Thống kê hằng ngày/);
        assert.equal(feature.playlistLimit(), null);
        await feature.enter('premium');
        assert.doesNotMatch(container.innerHTML, /data-view-link="checkout\//);
        await feature.enter('checkout', 'premium-month');
        assert.match(container.innerHTML, /Không cần mua thêm Premium/);
        assert.doesNotMatch(container.innerHTML, /premium-checkout-form/);
    });
});

test('User benefits and expired Premium restore Free limits without offering advanced statistics', async () => {
    await withFeature('USER', { status: 'ACTIVE', planId: 'premium-month', expiresAt: '2020-01-01T00:00:00Z' }, async (feature, container) => {
        await feature.enter('subscription');
        assert.match(container.innerHTML, /Premium đã hết hạn/);
        assert.match(container.innerHTML, /60 phút/);
        assert.match(container.innerHTML, /tối đa 5 playlist/);
        assert.doesNotMatch(container.innerHTML, /Thống kê hằng ngày/);
        assert.equal(feature.playlistLimit(), 5);
    });
});

test('Premium user gets 180 minutes and statistics with normal purchase navigation', async () => {
    await withFeature('USER', { status: 'ACTIVE', planId: 'premium-month', expiresAt: new Date(Date.now() + 86400000).toISOString() }, async (feature, container) => {
        await feature.enter('subscription');
        assert.match(container.innerHTML, /180 phút/);
        assert.match(container.innerHTML, /Thống kê hằng ngày/);
        assert.doesNotMatch(container.innerHTML, /Trang nghệ sĩ, album/);
        assert.equal(feature.playlistLimit(), null);
        await feature.enter('premium');
        assert.match(container.innerHTML, /data-view-link="checkout\/premium-month"/);
    });
});
