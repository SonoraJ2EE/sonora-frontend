import {defineConfig, loadEnv} from 'vite';
import {fileURLToPath} from 'node:url';
import {composeHtml} from './tools/html.mjs';

export default defineConfig(({mode}) => {
    const env = loadEnv(mode, process.cwd(), '');
    const target = env.API_PROXY_TARGET || 'https://sonora-backend-0vtr.onrender.com';
    const proxy = {
        '/api': {
            target,
            changeOrigin: true,
            cookieDomainRewrite: ''
        },
        ...Object.fromEntries(['/oauth2/', '/login/oauth2/'].map(path => [path, {
            target,
            changeOrigin: true,
            cookieDomainRewrite: '',
            configure(server) {
                server.on('proxyReq', (upstream, request) => {
                    upstream.setHeader('Forwarded', `host="${request.headers.host}";proto=http`);
                });
            }
        }]))
    };
    const forwardPaymentReturn = (request, response, next) => {
        const url = new URL(request.url, 'http://localhost');
        if (request.method !== 'GET' || url.pathname !== '/premium' || !url.searchParams.has('orderRef')) return next();
        const orderRef = url.searchParams.get('orderRef');
        if (!/^[a-zA-Z0-9_-]{1,100}$/.test(orderRef)) return next();
        response.writeHead(303, {Location: `/#payment-result/${orderRef}`, 'Cache-Control': 'no-store'});
        response.end();
    };
    proxy['/api'].configure = server => {
        server.on('proxyReq', (upstream, request) => {
            if (request.headers.origin === `http://${request.headers.host}`) upstream.removeHeader('origin');
        });
        server.on('proxyRes', (upstream, request) => {
            if (upstream.statusCode !== 303 || !request.url.startsWith('/api/payments/vnpay/return?')) return;
            const location = upstream.headers.location;
            if (!location) return;
            const redirect = new URL(location, target);
            if (redirect.pathname === '/premium' && redirect.searchParams.has('orderRef')) {
                upstream.headers.location = redirect.pathname + redirect.search;
            }
        });
    };
    return {
        define: {
            'import.meta.env.VITE_DATA_MODE': JSON.stringify(env.VITE_DATA_MODE || 'api'),
            'import.meta.env.VITE_API_CONTRACT': JSON.stringify(env.VITE_API_CONTRACT || (env.API_PROXY_TARGET ? '' : 'spring'))
        },
        plugins: [{
            name: 'sonora-html-partials',
            configureServer(server) { server.middlewares.use(forwardPaymentReturn); },
            configurePreviewServer(server) { server.middlewares.use(forwardPaymentReturn); },
            transformIndexHtml: {
                order: 'pre',
                handler: (html, context) => composeHtml(html, {
                    onFile: file => context.server?.watcher.add(file)
                })
            },
            handleHotUpdate({file, server}) {
                if (file.endsWith('.html')) {
                    server.ws.send({type: 'full-reload'});
                    return [];
                }
            }
        }],
        server: {
            port: 5173,
            strictPort: true,
            proxy
        },
        preview: {port: 4173, strictPort: true, proxy},
        build: {
            rolldownOptions: {
                input: {
                    listener: fileURLToPath(new URL('./index.html', import.meta.url)),
                    admin: fileURLToPath(new URL('./admin/index.html', import.meta.url))
                }
            }
        }
    };
});
