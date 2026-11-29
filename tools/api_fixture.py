"""Local API contract fixture for manual integration tests. Never a production backend.
python tools/api_fixture.py --port 8767 [--fail-save] [--fail-catalog] [--empty]
"""
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import argparse
import copy
import io
import json
import subprocess
import wave
from datetime import datetime, timedelta, timezone
from preview import Handler, SRC
import re
parser = argparse.ArgumentParser()
parser.add_argument('--port', type=int, default=8767)
parser.add_argument('--fail-save', action='store_true')
parser.add_argument('--fail-catalog', action='store_true')
parser.add_argument('--empty', action='store_true')
args = parser.parse_args()
repo_root = Path(__file__).resolve().parents[1]
result = subprocess.run(['node', '--input-type=module', '-e', "import { demoCatalog } from './src/features/music/api/demo-catalog.js'; console.log(JSON.stringify(demoCatalog));"], cwd=repo_root, capture_output=True, text=True, encoding='utf-8', check=True)
catalog = json.loads(result.stdout)
if args.empty: catalog = {key: [] for key in ('artists', 'tracks', 'albums', 'collections')}
library = {'likes': [], 'saved': [], 'savedAlbums': [], 'followedArtists': [], 'playlists': []}
plans = [{'id': 'fixture-month', 'name': 'Premium kiểm thử', 'amount': 29000, 'currency': 'VND', 'periodDays': 30}]
subscription = {'status': 'FREE', 'playlistLimit': 5}
orders = [{'id': 'fixture-order', 'planId': 'fixture-month', 'planName': 'Premium kiểm thử', 'amount': 29000, 'currency': 'VND', 'status': 'PENDING', 'createdAt': datetime.now(timezone.utc).isoformat()}]
audio_buffer = io.BytesIO()
with wave.open(audio_buffer, 'wb') as sound:
    sound.setnchannels(1); sound.setsampwidth(2); sound.setframerate(8000)
    sound.writeframes(b'\0\0' * 8000 * 60)
class ApiFixtureHandler(Handler):
    def send_body(self, body, kind='application/json', status=200):
        self.send_response(status); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/':
            index = (SRC / 'features/home/pages/index.html').read_text(encoding='utf-8-sig')
            views=[]
            for name in re.findall(r'th:replace="~\{(features/[^ ]+) :: view\}"', index):
                source=(SRC / (name+'.html')).read_text(encoding='utf-8-sig')
                views.append(source[source.index('<section th:fragment="view"'):source.rindex('</section>')+len('</section>')])
            layout=(SRC / 'app/layouts/demo.html').read_text(encoding='utf-8-sig').replace('<div th:replace="${content}"></div>', '\n'.join(views))
            layout=layout.replace('</head>', '<script>window.SONORA_CONFIG={mode:"api",apiBase:"/test-api"};</script></head>')
            self.send_body(layout.encode(), 'text/html; charset=utf-8'); return
        if path == '/test-api/catalog': self.send_body(json.dumps(catalog).encode(), status=503 if args.fail_catalog else 200); return
        if path == '/test-api/me/library': self.send_body(json.dumps(library).encode()); return
        if path == '/test-api/subscriptions/plans': self.send_body(json.dumps(plans).encode()); return
        if path == '/test-api/subscriptions/me': self.send_body(json.dumps(subscription).encode()); return
        if path == '/test-api/payments': self.send_body(json.dumps(orders).encode()); return
        if path.startswith('/test-api/payments/'):
            order = next((order for order in orders if order['id'] == path.rsplit('/', 1)[1]), None)
            self.send_body(json.dumps(order if order else {'error': 'not found'}).encode(), status=200 if order else 404); return
        if path.startswith('/test-api/songs/') and path.endswith('/stream-url'): self.send_body(b'{"url":"/test-audio.wav"}'); return
        if path == '/test-audio.wav': self.send_body(audio_buffer.getvalue(), 'audio/wav'); return
        super().do_GET()
    def do_POST(self):
        global library, subscription
        path = urlsplit(self.path).path
        if path == '/test-api/subscriptions/cancel':
            subscription = {**subscription, 'autoRenew': False}
            self.send_body(json.dumps(subscription).encode()); return
        if path == '/test-control/premium':
            body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
            orders[0].update({'status': body.get('status', 'PENDING'), 'entitlementApplied': body.get('entitlementApplied', False)})
            subscription = {'status': 'ACTIVE', 'planId': 'fixture-month', 'planName': 'Premium kiểm thử', 'autoRenew': True, 'expiresAt': (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()} if body.get('active') else {'status': 'FREE', 'playlistLimit': 5}
            self.send_body(b'{}'); return
        if path == '/test-api/payments/vnpay/create':
            # Contract recovery case: the server returns an already settled order.
            # This fixture never redirects to a real payment gateway.
            self.send_body(json.dumps({'order': orders[0], 'paymentUrl': None}).encode()); return
        if path != '/test-api/me/playlists': self.send_error(404); return
        body=json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
        if args.fail_save: self.send_body(b'{"error":"forbidden"}', status=403); return
        playlist={"id": str(100 + len(library['playlists'])), "title": body['title'], "tracks": body.get('tracks', [])}
        library['playlists'].append(playlist)
        self.send_body(json.dumps(playlist).encode(), status=201)
    def do_PUT(self):
        global library
        if urlsplit(self.path).path != '/test-api/me/library': self.send_error(404); return
        body=json.loads(self.rfile.read(int(self.headers.get('Content-Length', '0'))))
        if args.fail_save: self.send_body(b'{"error":"forbidden"}', status=403); return
        library={**copy.deepcopy(body), 'playlists': library['playlists']}; self.send_body(json.dumps(library).encode())
print(f'Sonora API contract fixture: http://127.0.0.1:{args.port} (silent test audio only)', flush=True)
ThreadingHTTPServer(('127.0.0.1', args.port), ApiFixtureHandler).serve_forever()
