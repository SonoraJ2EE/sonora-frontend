import {createAccountRepository} from '../../account/api/account-repository.js';
import {createAdminRepository} from '../api/admin-repository.js';
import {createStudioRepository} from '../../artist/api/studio-repository.js';
import {createEngagementRepository} from '../../engagement/api/engagement-repository.js';
import {createAdminFeature} from '../admin.js';
import {getRuntimeConfig} from '../../../app/config.js';
import {createScopedDemoWorkspace} from '../../../shared/lib/demo-session.js';

const $ = selector => document.querySelector(selector);
const views = [...document.querySelectorAll('[data-view]')];
const routes = new Set(views.map(view => view.dataset.view));
let user = null;
let admin;
let toastTimer;
let connectionReady = false;
let routeGeneration = 0;

const showToast = message => {
    clearTimeout(toastTimer);
    const toast = $('#admin-toast');
    toast.textContent = message;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
};
const showLogin = (message = '') => {
    user = null;
    routeGeneration++;
    admin?.invalidate();
    $('#admin-workspace').hidden = true;
    $('#admin-login').hidden = false;
    $('.skip-link').href = '#admin-main';
    document.title = 'Đăng nhập | Sonora Admin';
    $('#admin-login-error').textContent = message;
    $('#admin-login-error').hidden = !message;
    $('#admin-password').value = '';
};
const config = {
    ...getRuntimeConfig(),
    csrfToken: () => $('meta[name="_csrf"]')?.content,
    csrfHeader: () => $('meta[name="_csrf_header"]')?.content || 'X-CSRF-TOKEN',
    onUnauthorized: () => showLogin('Phiên làm việc đã hết hạn. Đăng nhập lại để tiếp tục.')
};
let storage;
try { storage = window.localStorage; } catch { /* Login reports unavailable demo storage. */ }
const dependencies = {storage, workspace: createScopedDemoWorkspace(storage, 'admin')};
const account = createAccountRepository(config, dependencies);
const repository = createAdminRepository(config, dependencies);
if (config.mode === 'demo') {
    $('#admin-demo-help').hidden = false;
    $('#admin-email').value = 'admin@example.test';
}
const defaultDestination = 'admin/overview';
const navigate = destination => {
    const safe = routes.has(destination.split('/')[0]) ? destination : defaultDestination;
    if (location.hash === `#${safe}`) renderRoute();
    else location.hash = safe;
};
admin = createAdminFeature({
    repository,
    studioRepository: createStudioRepository(config, dependencies),
    engagementRepository: createEngagementRepository(config, dependencies),
    getUser: () => user,
    requireUser: () => { if (user) return true; showLogin(); return false; },
    navigate, showToast,
    standalone: true
});

async function renderRoute(focus = true) {
    if (!user) return;
    let parts;
    try { parts = location.hash.slice(1).split('/').map(decodeURIComponent); }
    catch { parts = []; }
    let [route, id = ''] = parts;
    const springRoute = route === 'admin' ? ['overview', 'songs', 'applications', 'reports', 'appeals', 'billing', 'audit'].includes(id)
        : ['admin-song', 'admin-application', 'admin-report', 'admin-appeal', 'admin-order', 'admin-audit'].includes(route);
    if (!routes.has(route) || parts.length > 2 || (repository.spring && !springRoute)) {
        [route, id] = defaultDestination.split('/');
        history.replaceState(null, '', `${location.pathname}#${defaultDestination}`);
    }
    const token = ++routeGeneration;
    views.forEach(view => { view.hidden = view.dataset.view !== route; });
    $('#admin-login').hidden = true;
    $('#admin-workspace').hidden = false;
    $('.skip-link').href = '#admin-workspace-main';
    $('#admin-current-user').textContent = user.fullName;
    await admin.enter(route, id);
    if (token !== routeGeneration || !user) return;
    window.scrollTo({top: 0, behavior: 'instant'});
    if (focus) document.querySelector(`[data-view="${route}"] h1`)?.focus({preventScroll: true});
}

async function acceptSession(value) {
    if (!value || value.role !== 'ADMIN') {
        if (value && !repository.spring) await account.logout();
        showLogin(value ? 'Tài khoản này chưa được cấp quyền quản trị.' : '');
        return;
    }
    // Verify assigned capabilities before exposing the workspace.
    const access = await repository.access();
    if (!access.capabilities.length) {
        await account.logout();
        showLogin('Tài khoản này chưa được cấp quyền quản trị.');
        return;
    }
    user = value;
    await renderRoute(false);
}

async function connect() {
    const button = $('#admin-login-submit');
    button.disabled = true;
    $('#admin-connect-retry').hidden = true;
    try {
        await acceptSession(await account.getSession());
        connectionReady = true;
    } catch (error) {
        connectionReady = false;
        showLogin(error.message);
        $('#admin-connect-retry').hidden = false;
    } finally {
        button.disabled = !connectionReady;
        button.textContent = 'Đăng nhập';
    }
}

$('#admin-login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!connectionReady || !form.reportValidity()) return;
    const button = $('#admin-login-submit');
    button.disabled = true;
    button.textContent = 'Đang đăng nhập…';
    $('#admin-login-error').hidden = true;
    try { await acceptSession(await account.login(Object.fromEntries(new FormData(form)))); }
    catch (error) {
        showLogin(error.status === 403 ? 'Tài khoản này chưa được cấp quyền quản trị.' : error.message);
        $('#admin-login-error').focus();
        // Login rotates CSRF; refresh even if the capability check fails.
        try { await account.getSession(); } catch { connectionReady = false; $('#admin-connect-retry').hidden = false; }
    } finally { button.disabled = !connectionReady; button.textContent = 'Đăng nhập'; }
});
$('#admin-connect-retry').addEventListener('click', connect);
$('#admin-logout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
        await account.logout();
        showLogin();
        await connect();
        $('#admin-email').focus();
    } catch (error) { showToast(error.message); }
    finally { button.disabled = false; }
});
document.addEventListener('click', event => {
    const close = event.target.closest('[data-action="close-modal"]');
    if (close) close.closest('dialog')?.close();
    const link = event.target.closest('[data-view-link]');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link.dataset.viewLink);
});
window.addEventListener('hashchange', () => renderRoute());
views.forEach(view => { view.hidden = true; });
connect();
