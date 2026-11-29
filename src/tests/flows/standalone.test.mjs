import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAppConfig} from '../../app/config.js';
import {createScopedDemoWorkspace} from '../../shared/lib/demo-session.js';
import {createAccountRepository, createDemoWorkspace} from '../../features/account/api/account-repository.js';
import {createStudioRepository} from '../../features/artist/api/studio-repository.js';
import {createAdminRepository} from '../../features/admin/api/admin-repository.js';
import {composeHtml, renderPage} from '../../../tools/html.mjs';

test('standalone pages contain complete routes without server template directives', async () => {
    const listener = await renderPage();
    const admin = await renderPage('admin');
    assert.equal([...listener.matchAll(/data-view="/g)].length, 38);
    assert.equal([...admin.matchAll(/data-view="/g)].length, 8);
    for (const html of [listener, admin]) {
        assert.doesNotMatch(html, /th:|xmlns:th|<!--\s*include:/);
        assert.match(html, /<script type="module" src="\/src\//);
    }
    assert.match(listener, /id="sonora-audio"/);
    assert.match(admin, /id="admin-login-form"/);
    await assert.rejects(composeHtml('<!-- include: ../outside.html -->'), /Invalid/);
});

test('demo is the default; API mode and gateway hosts require explicit valid configuration', () => {
    assert.equal(resolveAppConfig().mode, 'demo');
    assert.deepEqual(resolveAppConfig({VITE_DATA_MODE: 'api', VITE_PAYMENT_HOSTS: 'pay.example.com, gateway.example.com'}), {
        mode: 'api', apiBase: '/api', paymentHosts: ['pay.example.com', 'gateway.example.com']
    });
    assert.throws(() => resolveAppConfig({VITE_DATA_MODE: 'typo'}));
    assert.throws(() => resolveAppConfig({VITE_API_BASE: '//other.example.com'}));
    assert.throws(() => resolveAppConfig({VITE_PAYMENT_HOSTS: 'https://pay.example.com/path'}));
});

test('listener submissions can be approved by an independent admin demo session', async () => {
    const values = new Map();
    const storage = {getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value)};
    const listenerWorkspace = createDemoWorkspace(storage);
    const adminWorkspace = createScopedDemoWorkspace(storage, 'admin');
    const listener = createAccountRepository({}, {storage, workspace: listenerWorkspace});
    const admin = createAccountRepository({}, {storage, workspace: adminWorkspace});
    const listenerStudio = createStudioRepository({}, {storage, workspace: listenerWorkspace});
    const adminStudio = createStudioRepository({}, {storage, workspace: adminWorkspace});
    const adminRepository = createAdminRepository({}, {storage, workspace: adminWorkspace});

    assert.equal(await admin.getSession(), null);
    assert.equal((await listener.getSession()).id, 'demo-user');
    const application = await listenerStudio.apply({artistName: 'Standalone Artist', bio: 'Demo music', portfolioUrl: 'https://example.test/music', rightsConfirmed: true}, 'standalone-application');
    await admin.login({email: 'admin@example.test', password: 'DemoOnly8'});
    assert.ok((await adminRepository.access()).capabilities.includes('artist.review'));
    assert.equal((await listener.getSession()).id, 'demo-user');
    await adminStudio.reviewApplication(application.id, 'approve', {version: application.version});
    assert.equal((await listener.getSession()).role, 'ARTIST');
    assert.equal((await listener.getSession()).id, 'demo-user');

    // Recreating repositories models reloads in each tab.
    const restoredAdmin = createAccountRepository({}, {storage, workspace: createScopedDemoWorkspace(storage, 'admin')});
    assert.equal((await restoredAdmin.getSession()).id, 'demo-admin');
    await restoredAdmin.logout();
    assert.equal(await admin.getSession(), null);
    assert.equal((await listener.getSession()).id, 'demo-user');
    await admin.login({email: 'admin@example.test', password: 'DemoOnly8'});
    await listener.logout();
    assert.equal((await admin.getSession()).id, 'demo-admin');
    assert.equal(await listener.getSession(), null);
});
