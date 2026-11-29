import {defineConfig, loadEnv} from 'vite';
import {fileURLToPath} from 'node:url';
import {composeHtml} from './tools/html.mjs';

export default defineConfig(({mode}) => {
    const env = loadEnv(mode, process.cwd(), '');
    return {
        plugins: [{
            name: 'sonora-html-partials',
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
            proxy: env.API_PROXY_TARGET ? {
                '/api': {target: env.API_PROXY_TARGET, changeOrigin: true}
            } : undefined
        },
        preview: {port: 4173, strictPort: true},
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
