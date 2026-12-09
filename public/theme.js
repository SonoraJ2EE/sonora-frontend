(() => {
    const root = document.documentElement;
    const storageKey = 'sonora.theme';
    const defaultTheme = root.dataset.theme || 'dark';
    const isTheme = (value) => value === 'light' || value === 'dark';
    try {
        const saved = localStorage.getItem(storageKey);
        if (isTheme(saved)) root.dataset.theme = saved;
    } catch {
        // The theme can still change for the current page.
    }

    function apply(theme) {
        root.dataset.theme = theme;
        document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
            button.setAttribute('aria-pressed', String(theme === 'dark'));
            button.title = theme === 'dark' ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối';
        });
    }

    document.addEventListener('DOMContentLoaded', () => apply(root.dataset.theme));
    document.addEventListener('click', (event) => {
        if (!event.target.closest('[data-theme-toggle]')) return;
        const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        apply(theme);
        try { localStorage.setItem(storageKey, theme); } catch { /* Keep the current page's theme. */ }
    });
    window.addEventListener('storage', (event) => {
        if (event.key === storageKey) apply(isTheme(event.newValue) ? event.newValue : defaultTheme);
    });
})();
