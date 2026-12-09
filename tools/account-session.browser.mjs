import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const identity = {
    id: 42, fullName: 'Fixture Listener', email: 'listener@example.test', role: 'USER',
    avatarUrl: '/images/placeholder.svg'
};
const demoIdentity = /Minh Anh|minhanh@example\.test|photo-1494790108377-be9c29b29330/;
const csrf = {token: 'fixture-csrf', headerName: 'X-CSRF-TOKEN'};

async function start(t, mode) {
    const server = await createServer({
        define: {
            'import.meta.env.VITE_DATA_MODE': JSON.stringify(mode),
            'import.meta.env.VITE_API_CONTRACT': JSON.stringify('spring')
        },
        server: {host: '127.0.0.1', port: 0, hmr: false}
    });
    let browser;
    t.after(async () => {
        await browser?.close();
        await server.close();
    });
    await server.listen();
    browser = await chromium.launch({
        executablePath: process.env.SONORA_BROWSER_EXECUTABLE || undefined
    });
    return {browser, origin: new URL(server.resolvedUrls.local[0]).origin};
}

async function observe(page, origin) {
    // Block CDN assets so the fixture has no dependencies outside the local server.
    await page.route(url => url.origin !== origin, route => route.abort());
    const documents = [];
    page.on('request', request => {
        if (request.isNavigationRequest()) documents.push(new URL(request.url()).pathname);
    });
    await page.addInitScript(() => {
        window.accountRenders = [];
        const selectors = '.profile-mini, .avatar-button, #account-modal, #home-title, #profile-form';
        const sample = () => {
            const current = [...document.querySelectorAll(selectors)].map(node => [
                node.textContent, node.getAttribute('aria-label'),
                ...[...node.querySelectorAll('img')].map(image => image.getAttribute('src')),
                ...[...node.querySelectorAll('input')].map(input => input.value)
            ]).flat().join(' ');
            if (current && current !== window.accountRenders.at(-1)) window.accountRenders.push(current);
        };
        new MutationObserver(sample).observe(document, {
            childList: true, subtree: true, attributes: true, characterData: true
        });
        function frame() { sample(); requestAnimationFrame(frame); }
        requestAnimationFrame(frame);
    });
    return documents;
}

async function expectPending(page) {
    const title = page.locator('#account-title');
    await title.waitFor({state: 'attached'});
    assert.equal(await title.textContent(), 'Đang kiểm tra phiên…');
    assert.equal(await page.locator('.avatar-button').getAttribute('aria-label'), 'Tài khoản');
    assert.equal(await page.locator('.profile-mini strong').textContent(), 'Tài khoản');
    assert.equal(await page.locator('#profile-form').count(), 0);
    assert.equal(await page.locator('.profile-mini img[src], .avatar-button img[src]').count(), 0);
    assert.equal(await page.locator('#account-modal .account-links > *').count(), 0);
    await expectRendersWithoutDemo(page, false);
}

async function expectRendersWithoutDemo(page, signedIn) {
    const renders = await page.evaluate(() => window.accountRenders);
    assert.ok(renders.length);
    for (const snapshot of renders) {
        assert.doesNotMatch(snapshot, demoIdentity);
        if (!signedIn) {
            for (const value of [identity.fullName, identity.email, identity.avatarUrl]) {
                assert.ok(!snapshot.includes(value), snapshot);
            }
        }
    }
}

test('Spring callback and logout keep account identity neutral until the session resolves', async t => {
    const {browser, origin} = await start(t, 'api');
    for (const [name, viewport] of [
        ['desktop', {width: 1440, height: 900}], ['mobile', {width: 390, height: 844}]
    ]) {
        await t.test(name, async t => {
            const page = await browser.newPage({viewport});
            t.after(() => page.close());
            const documents = await observe(page, origin);
            await page.addInitScript(() => localStorage.setItem('sonora.workspace.demo.v1', JSON.stringify({
                version: 1, sessionId: 'demo-user',
                users: [{id: 'demo-user', fullName: 'Minh Anh', email: 'minhanh@example.test', role: 'USER', locked: false}]
            })));
            const moduleGate = Promise.withResolvers();
            const sessionGate = Promise.withResolvers();
            const guestGate = Promise.withResolvers();
            const catalogGate = Promise.withResolvers();
            let signedIn = true;
            await page.route('**/src/app/main.js', async route => {
                await moduleGate.promise;
                await route.continue();
            });
            await page.route('**/login/oauth2/code/google?*', route => route.fulfill({
                status: 302, headers: {Location: '/#account'}
            }));
            await page.route(`${origin}/api/**`, async route => {
                const path = new URL(route.request().url()).pathname;
                switch (path) {
                    case '/api/auth/csrf':
                        return route.fulfill({json: csrf});
                    case '/api/auth/me':
                        if (signedIn) {
                            await sessionGate.promise;
                            return route.fulfill({json: identity});
                        }
                        await guestGate.promise;
                        return route.fulfill({status: 401, json: {}});
                    case '/api/auth/logout':
                        assert.equal(route.request().headers()['x-csrf-token'], 'fixture-csrf');
                        signedIn = false;
                        return route.fulfill({status: 204});
                    case '/api/songs':
                        await catalogGate.promise;
                        return route.fulfill({json: []});
                    case '/api/favorites':
                    case '/api/playlists':
                        return route.fulfill({json: []});
                    case '/api/me/library/engagement':
                        return route.fulfill({json: {savedAlbums: [], followedArtists: []}});
                    case '/api/users/me':
                        return route.fulfill({json: identity});
                    case '/api/auth/google/status':
                        return route.fulfill({json: {enabled: false}});
                    case '/api/recommendations':
                        return route.fulfill({json: {songs: []}});
                    // Other feature requests are isolated from production.
                    default:
                        return route.fulfill({status: 503, json: {}});
                }
            });

            const sessionRequest = page.waitForRequest('**/api/auth/me');
            await page.goto(`${origin}/login/oauth2/code/google?code=fixture`, {waitUntil: 'commit'});
            assert.equal(new URL(page.url()).hash, '#account');
            await expectPending(page);
            moduleGate.resolve();
            await sessionRequest;
            if (name === 'mobile') {
                await page.locator('.mobile-menu').click();
                assert.ok(await page.locator('.profile-mini strong').isVisible());
                await page.locator('.sidebar-close').click();
            }
            await expectPending(page);

            sessionGate.resolve();
            await page.waitForFunction(fullName => document.querySelector('.profile-mini strong')?.textContent === fullName, identity.fullName);
            assert.equal(await page.locator('.avatar-button img').getAttribute('src'), identity.avatarUrl);
            assert.equal(await page.locator('#profile-form').count(), 0);
            catalogGate.resolve();
            await page.waitForURL('**/#profile');
            const email = page.locator('#profile-form [name="email"]');
            await email.waitFor();
            assert.equal(await email.inputValue(), identity.email);
            assert.equal(await page.locator('#profile-form [name="fullName"]').inputValue(), identity.fullName);
            assert.deepEqual(documents, ['/login/oauth2/code/google', '/']);
            await expectRendersWithoutDemo(page, true);

            await page.evaluate(() => { location.hash = 'home'; });
            await page.locator('[data-view="home"]').waitFor();
            await page.evaluate(() => { location.hash = 'account'; });
            await page.waitForURL('**/#profile');
            await email.waitFor();
            assert.deepEqual(documents, ['/login/oauth2/code/google', '/']);

            await page.locator('.avatar-button').click();
            assert.equal(await page.locator('#account-title').textContent(), `Chào ${identity.fullName}.`);
            const guestRequest = page.waitForRequest('**/api/auth/me');
            await page.locator('#account-modal [data-account-action="logout"]').click();
            await guestRequest;
            await expectPending(page);
            guestGate.resolve();
            await page.locator('[data-view="home"]').waitFor();
            assert.equal(await page.locator('.profile-mini strong').textContent(), 'Khách nghe nhạc');
            assert.equal(await page.locator('.avatar-button').getAttribute('aria-label'), 'Đăng nhập hoặc đăng ký');
            assert.equal(await page.locator('.avatar-button img[src]').count(), 0);
            assert.deepEqual(documents, ['/login/oauth2/code/google', '/', '/']);
            await expectRendersWithoutDemo(page, false);
        });
    }
    await t.test('callback without a session', async t => {
        const page = await browser.newPage();
        t.after(() => page.close());
        const documents = await observe(page, origin);
        const guestGate = Promise.withResolvers();
        await page.route(`${origin}/api/**`, async route => {
            const path = new URL(route.request().url()).pathname;
            if (path === '/api/auth/me') {
                await guestGate.promise;
                return route.fulfill({status: 401, json: {}});
            }
            if (path === '/api/auth/csrf') return route.fulfill({json: csrf});
            return route.fulfill({json: path === '/api/songs' ? [] : {}});
        });
        const sessionRequest = page.waitForRequest('**/api/auth/me');
        await page.goto(`${origin}/#account`);
        await sessionRequest;
        await expectPending(page);
        guestGate.resolve();
        await page.waitForURL('**/#login');
        await page.locator('#login-form').waitFor();
        assert.equal(await page.locator('.profile-mini strong').textContent(), 'Khách nghe nhạc');
        assert.deepEqual(documents, ['/']);
        await expectRendersWithoutDemo(page, false);

        await page.evaluate(() => { location.hash = 'home'; });
        await page.locator('[data-view="home"]').waitFor();
        await page.evaluate(() => { location.hash = 'account'; });
        await page.waitForURL('**/#login');
        await page.locator('#login-form').waitFor();
        await page.goBack();
        await page.locator('[data-view="home"]').waitFor();
        await page.goForward();
        await page.locator('#login-form').waitFor();
        assert.deepEqual(documents, ['/']);
    });
});

test('demo hydrates the demo account without an authentication request', async t => {
    const {browser, origin} = await start(t, 'demo');
    const page = await browser.newPage();
    const documents = await observe(page, origin);
    const apiRequests = [];
    await page.route(`${origin}/api/**`, route => {
        apiRequests.push(route.request().url());
        return route.abort();
    });
    await page.goto(`${origin}/#account`);
    await page.waitForURL('**/#profile');
    const email = page.locator('#profile-form [name="email"]');
    await email.waitFor();
    assert.equal(await email.inputValue(), 'minhanh@example.test');
    assert.equal(await page.locator('.profile-mini strong').textContent(), 'Minh Anh');
    assert.equal(await page.locator('.avatar-button .avatar-fallback').textContent(), 'MA');
    assert.equal(await page.locator('.profile-guest').isVisible(), false);
    await page.locator('#sidebar [data-action="account"]').click();
    await page.locator('#account-modal [data-account-action="logout"]').waitFor();
    assert.equal(new URL(page.url()).hash, '#profile');
    assert.deepEqual(apiRequests, []);
    assert.deepEqual(documents, ['/']);
});


test('desktop guest sidebar opens login directly and stays pinned at low height', async t => {
    const {browser, origin} = await start(t, 'api');
    const page = await browser.newPage({viewport: {width: 1280, height: 480}});
    await observe(page, origin);
    const catalog = Promise.withResolvers();
    await page.route(`${origin}/api/**`, async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/auth/me') return route.fulfill({status: 401, json: {}});
        if (path === '/api/auth/csrf') return route.fulfill({json: csrf});
        if (path === '/api/songs') await catalog.promise;
        return route.fulfill({json: path === '/api/songs' ? [] : {}});
    });

    await page.goto(origin);
    const guest = page.getByRole('link', {name: 'Khách nghe nhạc Chưa đăng nhập Đăng nhập'});
    const sidebarMenu = page.locator('#sidebar [data-action="account"]');
    const dialog = page.locator('#account-modal');
    await page.getByText('Khách nghe nhạc', {exact: true}).filter({visible: true}).waitFor();
    assert.equal(await guest.isVisible(), false);
    catalog.resolve();
    await guest.waitFor();
    assert.equal(await sidebarMenu.isVisible(), false);
    const bottom = (await guest.boundingBox()).y + (await guest.boundingBox()).height;
    assert.ok(bottom <= 480 && bottom >= 450);
    const scroll = page.locator('.sidebar-scroll');
    assert.ok(await scroll.evaluate(node => { node.scrollTop = node.scrollHeight; return node.scrollTop; }));
    const scrolled = await guest.boundingBox();
    assert.equal(scrolled.y + scrolled.height, bottom);

    const heading = page.locator('#login-title');
    await guest.locator('.avatar-fallback').click();
    await page.waitForURL('**/#login');
    await page.locator('#login-form').waitFor();
    assert.equal(await dialog.isVisible(), false);
    assert.equal(await heading.evaluate(node => node === document.activeElement), true);

    await page.goBack();
    await page.locator('[data-view="home"]').waitFor();
    const precedingLink = page.locator('.premium-entry');
    await precedingLink.focus();
    await page.keyboard.press('Tab');
    assert.equal(await guest.evaluate(node => node === document.activeElement && node.matches(':focus-visible')), true);
    await page.keyboard.press('Enter');
    await page.waitForURL('**/#login');
    await page.locator('#login-form').waitFor();
    assert.equal(await heading.evaluate(node => node === document.activeElement), true);

    await page.setViewportSize({width: 390, height: 844});
    await page.locator('.mobile-menu').click();
    assert.equal(await guest.isVisible(), false);
    await sidebarMenu.click();
    await dialog.waitFor();
    assert.equal(new URL(page.url()).hash, '#login');
});
