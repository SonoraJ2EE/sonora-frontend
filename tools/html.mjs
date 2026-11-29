import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const projectRoot = fileURLToPath(new URL('../', import.meta.url));

// Compose local HTML partials at build time; the browser receives complete HTML.
export async function composeHtml(html, {root = projectRoot, stack = [], onFile} = {}) {
    const includes = [...html.matchAll(/<!--\s*include:\s*([^\s]+)\s*-->/g)];
    for (const match of includes) {
        const file = path.resolve(root, match[1]);
        if (!file.startsWith(`${path.resolve(root)}${path.sep}`) || stack.includes(file)) {
            throw new Error(`Invalid or circular HTML include: ${match[1]}`);
        }
        onFile?.(file);
        const partial = await composeHtml(await readFile(file, 'utf8'), {root, stack: [...stack, file], onFile});
        html = html.replace(match[0], () => partial);
    }
    return html;
}

export async function renderPage(page = 'listener') {
    return composeHtml(await readFile(path.join(projectRoot, page === 'admin' ? 'admin/index.html' : 'index.html'), 'utf8'));
}
