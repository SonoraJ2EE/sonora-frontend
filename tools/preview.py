"""Preview the Thymeleaf demo shell without Spring. No backend emulation.
Run: python tools/preview.py --port 8766
"""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import unquote, urlsplit
import argparse
import mimetypes
import re
ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        route = unquote(urlsplit(self.path).path)
        if route == '/':
            index = (SRC / 'features/home/pages/index.html').read_text(encoding='utf-8-sig')
            views = []
            for name in re.findall(r'th:replace="~\{(features/[^ ]+) :: view\}"', index):
                source = (SRC / (name + '.html')).read_text(encoding='utf-8-sig')
                views.append(source[source.index('<section th:fragment="view"'):source.rindex('</section>') + len('</section>')])
            layout = (SRC / 'app/layouts/demo.html').read_text(encoding='utf-8-sig')
            body = layout.replace('<div th:replace="${content}"></div>', '\n'.join(views)).encode('utf-8')
            content_type = 'text/html; charset=utf-8'
        elif route.startswith('/assets/'):
            target = (SRC / route.removeprefix('/assets/')).resolve()
            if not target.is_relative_to(SRC) or not target.is_file() or 'tests' in target.relative_to(SRC).parts:
                self.send_error(404); return
            body = target.read_bytes()
            content_type = 'text/javascript' if target.suffix in ('.js', '.mjs') else mimetypes.guess_type(target)[0] or 'application/octet-stream'
        elif route.startswith('/images/'):
            target = (ROOT / 'public' / route.lstrip('/')).resolve()
            if not target.is_relative_to(ROOT / 'public') or not target.is_file(): self.send_error(404); return
            body = target.read_bytes(); content_type = mimetypes.guess_type(target)[0] or 'application/octet-stream'
        else:
            self.send_error(404); return
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8766)
    args = parser.parse_args()
    print(f'Sonora frontend preview: http://127.0.0.1:{args.port}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', args.port), Handler).serve_forever()
