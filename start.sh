#!/bin/sh
# Serves this folder and opens it. Browsers refuse to load 3D models from a double-clicked file.
# The open page reloads itself when a file changes.
cd "$(dirname "$0")" || exit 1
PORT="${1:-8082}"
(sleep 1; xdg-open "http://localhost:$PORT") &
exec python3 - "$PORT" <<'PY'
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Added to the page as it is served. Waits until the files have stopped changing, so it never loads half an edit.
RELOAD = b"""<script>
{ let loaded, before;
  setInterval(async () => {
    try {
      const now = await (await fetch('/__version')).text();
      loaded ??= now;
      if (now !== loaded && now === before) location.reload();
      before = now;
    } catch {}
  }, 1000); }
</script>
"""

def version():
    files = [f for f in [*Path('.').glob('*.js'), *Path('.').glob('*.html'), *Path('assets').glob('*')] if f.is_file()]
    return str(sorted((f.name, f.stat().st_mtime_ns) for f in files)).encode()

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')      # check for changed files, so old and new code never mix
        super().end_headers()

    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/__version':
            body, kind = version(), 'text/plain'
        elif path in ('/', '/index.html'):
            body, kind = Path('index.html').read_bytes().replace(b'</body>', RELOAD + b'</body>'), 'text/html; charset=utf-8'
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass

try:
    ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), Handler).serve_forever()
except KeyboardInterrupt:
    pass
PY
