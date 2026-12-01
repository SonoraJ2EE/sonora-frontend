export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const icon = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
export const formatDate = (value) => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Chưa cập nhật';
export const validId = (value) => (typeof value === 'string' || typeof value === 'number') && /^[a-zA-Z0-9_-]{1,120}$/.test(String(value));
export const safeUrl = (value) => {
    if (typeof value !== 'string' || !value || /[\\\s\x00-\x1f]/.test(value)) return '';
    try { const url = new URL(value, 'https://sonora.invalid'); const root = /^\/(?!\/)/.test(value) && url.origin === 'https://sonora.invalid'; return (root || /^https:\/\//i.test(value)) && url.protocol === 'https:' && !url.username && !url.password ? value : ''; } catch { return ''; }
};
export const safeDestination = (value, fallback = 'home') => typeof value === 'string' && /^(home|search|discover|library|liked|history|profile|verify-email|settings|artist-studio|artist-application|artist-upload|admin|premium|subscription|notifications|community|following|reports|appeals|onboarding|account-security|confirm-email|artist-albums|album-editor|moderation-cases|admin\/(overview|songs|users|applications|reports|appeals|billing|audit|access)|moderation-cases\/(reports|appeals)|(admin-song|admin-application|admin-user|admin-report|admin-appeal|admin-order|admin-audit|checkout|payment-result|playlist|shared-playlist|song|artist|album|artist-upload|user|release|album-editor|appeals)\/[a-zA-Z0-9_-]+)$/.test(value) ? value : fallback;
export function formError(form, error) {
    const region = form.querySelector('[data-form-error]');
    if (region) { region.textContent = error.message || 'Chưa lưu được thay đổi. Thử lại nhé.'; region.hidden = false; region.focus(); }
    for (const [name, message] of Object.entries(error.fields || {})) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLElement && typeof message === 'string') { field.setAttribute('aria-invalid', 'true'); const detail = document.createElement('small'); detail.className = 'field-error'; detail.dataset.serverError = ''; detail.textContent = message; detail.id = `error-${form.id}-${name}`; field.setAttribute('aria-describedby', detail.id); field.after(detail); }
    }
}
export function clearFormErrors(form) {
    form.querySelectorAll('[data-server-error]').forEach((node) => node.remove());
    form.querySelectorAll('[aria-invalid]').forEach((node) => { node.removeAttribute('aria-invalid'); node.removeAttribute('aria-describedby'); });
    const region = form.querySelector('[data-form-error]'); if (region) region.hidden = true;
}
