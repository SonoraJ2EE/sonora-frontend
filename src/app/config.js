export function resolveAppConfig(env = {}, overrides = {}) {
    const config = {
        mode: env.VITE_DATA_MODE || 'demo',
        apiBase: env.VITE_API_BASE || '/api',
        ...(env.VITE_API_CONTRACT === 'spring' ? {apiContract: 'spring'} : {}),
        paymentHosts: (env.VITE_PAYMENT_HOSTS || (env.VITE_API_CONTRACT === 'spring' ? 'sandbox.vnpayment.vn' : '')).split(',').map(host => host.trim()).filter(Boolean),
        ...overrides
    };
    if (!['demo', 'api'].includes(config.mode)) throw new Error('VITE_DATA_MODE must be demo or api.');
    if (typeof config.apiBase !== 'string' || !/^\/(?!\/)/.test(config.apiBase)) {
        throw new Error('VITE_API_BASE must be a same-origin path, such as /api.');
    }
    if (!Array.isArray(config.paymentHosts) || config.paymentHosts.some(host =>
        typeof host !== 'string' || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host)
    )) throw new Error('VITE_PAYMENT_HOSTS must contain HTTPS hostnames without URLs or ports.');
    return config;
}

export const appConfig = resolveAppConfig(import.meta.env || {});

export function getRuntimeConfig(overrides = globalThis.window?.SONORA_CONFIG || {}) {
    return resolveAppConfig({}, {...appConfig, ...overrides});
}
