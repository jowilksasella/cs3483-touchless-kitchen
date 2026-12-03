#!/usr/bin/env python3
"""Touchless Kitchen demo server: static files + natural neural text-to-speech.

    python tools/demo_server.py [--port 8765] [--bind 127.0.0.1] [--env .env]

Serves the repository folder (index.html, js/, css/, assets/ ...) like
`python -m http.server`, with correct MIME types, and adds a small TTS API:

    GET  /api/tts/status  -> {"ok", "provider", "hasDoubaoKey", "edgeAvailable", "voices": {"en", "yue"}}
    POST /api/tts         {"text": "...", "lang": "en"|"yue", "rate": 1.0} -> audio/mpeg

Tiers (the browser keeps Tier 3 by itself):
    1. Doubao-Seed-TTS-3.0 (Volcengine) when VOLC_API_KEY is set in .env / the environment
    2. edge-tts (Microsoft neural voices, `pip install edge-tts`) when installed
    3. the browser's SpeechSynthesis (js/voice_engine.js falls back on its own)

Secrets: .env, .env.*, .git/, tmp/ and every other dot-file are never served; the
API key is never logged or returned. Only the Python standard library is required.
"""
import argparse
import asyncio
import base64
import hashlib
import http.server
import json
import os
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

try:  # Tier 2 is optional
    import edge_tts  # type: ignore
except Exception:  # pragma: no cover - depends on the machine
    edge_tts = None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_ENV = os.path.join(ROOT, '.env')
DEFAULT_CACHE = os.path.join(ROOT, 'tmp', 'tts_cache')

DOUBAO_URL = 'https://voice.cn-beijing.volces.com/api/v3/text-to-speech/{voice}/streaming'
DOUBAO_TIMEOUT_S = 15
EDGE_TIMEOUT_S = 20
FAILED_TIER_COOLDOWN_S = 60  # a failed higher tier is skipped this long while a lower tier works
MAX_TEXT = 1000
MAX_BODY = 16 * 1024
PROVIDERS = ('auto', 'doubao', 'edge', 'off')

DEFAULTS = {
    'VOLC_API_KEY': '',
    'DOUBAO_VOICE_EN': 'multi_female_lisa_v3_uranus_bigtts',                     # Lisa 3.0 (US English)
    'DOUBAO_VOICE_YUE': 'multi_female_cantonesefemalevoicedb_4_v3_uranus_bigtts',  # Cantonese Xiaojie 3.0
    'DOUBAO_MODEL_ID': 'doubao-seed-tts-3.0',
    'EDGE_VOICE_EN': 'en-US-EmmaMultilingualNeural',
    'EDGE_VOICE_YUE': 'zh-HK-HiuGaaiNeural',
    'TTS_PROVIDER': 'auto',
}

MIME = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
    '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.map': 'application/json',
    '': 'application/octet-stream',
}


class TTSError(Exception):
    """A tier failed; the message never contains the API key."""


def log(msg, secret=''):
    if secret:
        msg = msg.replace(secret, '***')
    stamp = time.strftime('%H:%M:%S')
    try:
        print(f'[{stamp}] {msg}', file=sys.stderr, flush=True)
    except Exception:  # console encoding
        pass


# ----------------------------------------------------------------------------- .env

def parse_env_text(text):
    """KEY=VALUE lines; '#' comments; optional quotes and 'export '; BOM tolerated."""
    out = {}
    for raw in text.lstrip('\ufeff').splitlines():
        line = raw.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        if line.startswith('export '):
            line = line[7:].lstrip()
        key, _, val = line.partition('=')
        key, val = key.strip(), val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in '"\'':
            val = val[1:-1]
        elif ' #' in val:
            val = val.split(' #', 1)[0].rstrip()
        if key:
            out[key] = val
    return out


class EnvConfig:
    """Reads .env (re-read automatically when its mtime changes). os.environ wins."""

    def __init__(self, path=DEFAULT_ENV):
        self.path = path
        self._mtime = None
        self._values = {}
        self._lock = threading.Lock()

    def _reload(self):
        try:
            mtime = os.stat(self.path).st_mtime_ns
        except OSError:
            self._mtime, self._values = None, {}
            return
        if mtime == self._mtime:
            return
        try:
            with open(self.path, 'rb') as f:
                text = f.read().decode('utf-8-sig', errors='replace')
            self._values = parse_env_text(text)
            self._mtime = mtime
        except OSError:
            self._values = {}

    def get(self, key):
        env = os.environ.get(key)
        if env is not None and env.strip():
            return env.strip()
        with self._lock:
            self._reload()
            val = self._values.get(key, '')
        return val if val else DEFAULTS.get(key, '')


# ----------------------------------------------------------------------------- Tier 1: Doubao

def parse_doubao_jsonl(lines):
    """Concatenate the base64 'audio' events of a Doubao streaming response.

    `lines` is any iterable of bytes/str lines (an HTTP response works).
    Raises TTSError on an 'error' event or when no audio arrived.
    """
    audio = bytearray()
    for raw in lines:
        if isinstance(raw, bytes):
            raw = raw.decode('utf-8', errors='replace')
        line = raw.strip()
        if not line:
            continue
        try:
            evt = json.loads(line)
        except ValueError as e:
            raise TTSError(f'doubao: bad JSONL line ({e})') from None
        kind = evt.get('event')
        if kind == 'audio':
            chunk = evt.get('audio') or ''
            if chunk:
                audio += base64.b64decode(chunk)
        elif kind == 'error':
            err = evt.get('error') or {}
            raise TTSError('doubao error event: {} {} {}'.format(
                err.get('type', ''), err.get('code', ''), err.get('message', '')).strip())
        elif kind == 'final':
            break
        # 'ready' and 'alignment' carry no audio
    if not audio:
        raise TTSError('doubao: stream ended without audio')
    return bytes(audio)


def doubao_synthesize(text, lang, rate, cfg, opener=urllib.request.urlopen):
    key = cfg.get('VOLC_API_KEY')
    if not key:
        raise TTSError('doubao: no VOLC_API_KEY')
    voice = cfg.get('DOUBAO_VOICE_YUE' if lang == 'yue' else 'DOUBAO_VOICE_EN')
    body = {
        'text': text,
        'model_id': cfg.get('DOUBAO_MODEL_ID'),
        'language_code': lang,
        'output_format': {'format': 'mp3', 'sample_rate': 24000, 'bit_rate': 64000},
        'voice_settings': {'speed': rate, 'volume': 1.0, 'pitch': 0},
    }
    req = urllib.request.Request(
        DOUBAO_URL.format(voice=urllib.parse.quote(voice, safe='')),
        data=json.dumps(body, ensure_ascii=False).encode('utf-8'),
        method='POST',
        headers={'X-Api-Key': key, 'Content-Type': 'application/json', 'X-Request-Id': str(uuid.uuid4())},
    )
    try:
        with opener(req, timeout=DOUBAO_TIMEOUT_S) as resp:
            return parse_doubao_jsonl(resp)
    except urllib.error.HTTPError as e:
        detail = ''
        try:
            detail = e.read(600).decode('utf-8', errors='replace')
            parse_doubao_jsonl(detail.splitlines())
        except TTSError as te:
            detail = str(te)
        except Exception:
            pass
        raise TTSError(f'doubao HTTP {e.code}: {detail[:300]}'.replace(key, '***')) from None
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        raise TTSError(f'doubao request failed: {e}'.replace(key, '***')) from None


# ----------------------------------------------------------------------------- Tier 2: edge-tts

def edge_rate(rate):
    """1.0 -> '+0%', 0.9 -> '-10%', 1.15 -> '+15%'."""
    return f'{int(round((rate - 1.0) * 100)):+d}%'


def edge_synthesize(text, lang, rate, cfg):
    if edge_tts is None:
        raise TTSError('edge-tts not installed (pip install edge-tts)')
    voice = cfg.get('EDGE_VOICE_YUE' if lang == 'yue' else 'EDGE_VOICE_EN')

    async def run():
        buf = bytearray()
        comm = edge_tts.Communicate(text, voice, rate=edge_rate(rate))
        async for chunk in comm.stream():
            if chunk.get('type') == 'audio':
                buf += chunk['data']
        return bytes(buf)

    try:
        data = asyncio.run(asyncio.wait_for(run(), EDGE_TIMEOUT_S))
    except Exception as e:
        raise TTSError(f'edge-tts failed: {type(e).__name__}: {e}') from None
    if not data:
        raise TTSError('edge-tts returned no audio')
    return data


# ----------------------------------------------------------------------------- service

class TTSService:
    def __init__(self, cfg, cache_dir=DEFAULT_CACHE):
        self.cfg = cfg
        self.cache_dir = cache_dir
        self.edge_available = edge_tts is not None
        self.synthesizers = {'doubao': doubao_synthesize, 'edge': edge_synthesize}
        self.cooldown = {}  # tier -> time.monotonic() until which a failed tier is skipped

    def provider_setting(self):
        p = (self.cfg.get('TTS_PROVIDER') or 'auto').lower()
        return p if p in PROVIDERS else 'auto'

    def tiers(self):
        p = self.provider_setting()
        out = []
        if p in ('auto', 'doubao') and self.cfg.get('VOLC_API_KEY'):
            out.append('doubao')
        if p in ('auto', 'edge') and self.edge_available:
            out.append('edge')
        return out

    def voice(self, tier, lang):
        suffix = 'YUE' if lang == 'yue' else 'EN'
        return self.cfg.get(f'DOUBAO_VOICE_{suffix}' if tier == 'doubao' else f'EDGE_VOICE_{suffix}')

    def status(self):
        tiers = self.tiers()
        primary = tiers[0] if tiers else 'off'
        vt = primary if primary != 'off' else 'edge'
        return {
            'ok': bool(tiers),
            'provider': primary,
            'tiers': tiers,
            'hasDoubaoKey': bool(self.cfg.get('VOLC_API_KEY')),
            'edgeAvailable': self.edge_available,
            'voices': {'en': self.voice(vt, 'en'), 'yue': self.voice(vt, 'yue')},
        }

    def cache_path(self, tier, voice, lang, rate, text):
        key = json.dumps([tier, voice, lang, round(rate, 2), text], ensure_ascii=False)
        return os.path.join(self.cache_dir, hashlib.sha256(key.encode('utf-8')).hexdigest() + '.mp3')

    def write_atomic(self, path, data):
        os.makedirs(self.cache_dir, exist_ok=True)
        fd, part = tempfile.mkstemp(dir=self.cache_dir, suffix='.part')
        try:
            with os.fdopen(fd, 'wb') as f:
                f.write(data)
            os.replace(part, path)
        except Exception:
            try:
                os.unlink(part)
            except OSError:
                pass
            raise

    def synthesize(self, text, lang, rate):
        """-> (audio bytes, provider, 'hit'|'miss'); raises TTSError if every tier fails."""
        tiers = self.tiers()
        if not tiers:
            raise TTSError('no TTS provider available (TTS_PROVIDER=off, or no key and edge-tts missing)')
        secret = self.cfg.get('VOLC_API_KEY')
        paths = {t: self.cache_path(t, self.voice(t, lang), lang, rate, text) for t in tiers}
        for tier in tiers:  # any cached clip first (no network, no waiting on a failing tier)
            try:
                if os.path.getsize(paths[tier]) > 0:
                    with open(paths[tier], 'rb') as f:
                        return f.read(), tier, 'hit'
            except OSError:
                pass
        errors = []
        now = time.monotonic()
        for i, tier in enumerate(tiers):
            path = paths[tier]
            if self.cooldown.get(tier, 0) > now and i < len(tiers) - 1:
                errors.append(f'{tier}: skipped for {FAILED_TIER_COOLDOWN_S} s after a failure')
                continue
            try:
                data = self.synthesizers[tier](text, lang, rate, self.cfg)
            except TTSError as e:
                errors.append(str(e))
                self.cooldown[tier] = time.monotonic() + FAILED_TIER_COOLDOWN_S
                log(f'TTS tier {tier} failed: {e}', secret)
                continue
            except Exception as e:  # never crash the request thread
                errors.append(f'{tier}: {type(e).__name__}')
                self.cooldown[tier] = time.monotonic() + FAILED_TIER_COOLDOWN_S
                log(f'TTS tier {tier} crashed: {type(e).__name__}: {e}', secret)
                continue
            self.cooldown.pop(tier, None)
            try:
                self.write_atomic(path, data)
            except OSError as e:
                log(f'TTS cache write failed: {e}')
            return data, tier, 'miss'
        msg = '; '.join(errors) or 'all TTS tiers failed'
        raise TTSError(msg.replace(secret, '***') if secret else msg)


# ----------------------------------------------------------------------------- HTTP

def is_blocked(url_path):
    """True for dot-files (.env, .env.local, .git/...), tmp/..., '..', ':' streams, trailing-dot tricks."""
    p = urllib.parse.unquote(url_path.split('?', 1)[0].split('#', 1)[0]).replace('\\', '/')
    if '\x00' in p:
        return True
    segs = [s for s in p.split('/') if s not in ('', '.')]
    for i, s in enumerate(segs):
        t = s.rstrip(' .').lower()  # Windows ignores trailing dots/spaces: ".env." opens ".env"
        if s == '..' or ':' in s or t == '' or t.startswith('.') or (i == 0 and t == 'tmp'):
            return True
    return False


class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = 'KitchenDemo/1.0'
    extensions_map = MIME

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        if not getattr(self.server, 'quiet', False):
            super().log_message(fmt, *args)

    def end_headers(self):
        if self.path.startswith('/api/'):
            self.send_header('Cache-Control', 'no-store')
        elif self.path.startswith('/assets/tts/') and self.path.split('?', 1)[0].endswith('.mp3'):
            self.send_header('Cache-Control', 'public, max-age=86400')
            self.send_header('X-Kitchen-TTS', '1')
        else:
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('X-Kitchen-TTS', '1')  # lets js/voice_engine.js detect this server without a 404
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def guess_type(self, path):
        return MIME.get(os.path.splitext(path)[1].lower(), MIME[''])

    def list_directory(self, path):
        self.send_error(404, 'Not Found')
        return None

    def _outside_or_blocked(self, fs_path):
        root = os.path.realpath(self.directory)
        real = os.path.realpath(fs_path)
        try:
            rel = os.path.relpath(real, root)
        except ValueError:  # another drive
            return True
        if rel == os.pardir or rel.startswith(os.pardir + os.sep) or os.path.isabs(rel):
            return True
        return rel != '.' and is_blocked('/' + rel.replace(os.sep, '/'))

    def send_head(self):
        if is_blocked(self.path) or self._outside_or_blocked(self.translate_path(self.path)):
            self.send_error(404, 'Not Found')
            return None
        return super().send_head()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        route = self.path.split('?', 1)[0]
        if route == '/api/tts/status':
            return self._json(200, self.server.tts.status())
        if route.startswith('/api/'):
            return self._json(404, {'ok': False, 'error': 'unknown API'})
        return super().do_GET()

    def do_HEAD(self):
        if self.path.startswith('/api/'):
            return self._json(405, {'ok': False, 'error': 'method not allowed'})
        return super().do_HEAD()

    def do_POST(self):
        route = self.path.split('?', 1)[0]
        if route != '/api/tts':
            return self._json(404, {'ok': False, 'error': 'unknown API'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            n = -1
        if n <= 0 or n > MAX_BODY:
            return self._json(400, {'ok': False, 'error': 'missing or too large body'})
        try:
            req = json.loads(self.rfile.read(n).decode('utf-8'))
            text = ' '.join(str(req.get('text', '')).split())
            lang = str(req.get('lang', 'en')).lower()
            rate = float(req.get('rate', 1.0))
        except (ValueError, AttributeError, TypeError):
            return self._json(400, {'ok': False, 'error': 'invalid JSON'})
        if not text or len(text) > MAX_TEXT:
            return self._json(400, {'ok': False, 'error': f'text must be 1-{MAX_TEXT} characters'})
        if lang not in ('en', 'yue'):
            return self._json(400, {'ok': False, 'error': 'lang must be "en" or "yue"'})
        if rate != rate or rate in (float('inf'), float('-inf')):
            rate = 1.0
        rate = round(min(2.0, max(0.5, rate)), 2)
        try:
            data, provider, cache = self.server.tts.synthesize(text, lang, rate)
        except TTSError as e:
            return self._json(503, {'ok': False, 'error': str(e)})
        self.send_response(200)
        self.send_header('Content-Type', 'audio/mpeg')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('X-TTS-Provider', provider)
        self.send_header('X-TTS-Cache', cache)
        self.end_headers()
        self.wfile.write(data)
        log(f'TTS {provider} {cache} {lang} x{rate} {len(data)} B "{text[:40]}"')


class DemoServer(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, tts, quiet=False):
        super().__init__(address, Handler)
        self.tts = tts
        self.quiet = quiet

    def handle_error(self, *args):
        # The browser aborts a superseded /api/tts fetch on purpose (rapid "Next step"): not an error.
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(*args)


def make_server(port=8765, bind='127.0.0.1', env_path=DEFAULT_ENV, cache_dir=DEFAULT_CACHE, quiet=False):
    return DemoServer((bind, port), TTSService(EnvConfig(env_path), cache_dir), quiet=quiet)


def main(argv=None):
    ap = argparse.ArgumentParser(description='Touchless Kitchen demo server (static files + neural TTS)')
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--bind', default='127.0.0.1', help='default 127.0.0.1 = this PC only')
    ap.add_argument('--env', default=DEFAULT_ENV, help='path of the .env file (default: repo .env)')
    ap.add_argument('--quiet', action='store_true', help='do not log static file requests')
    a = ap.parse_args(argv)
    try:
        srv = make_server(a.port, a.bind, a.env, quiet=a.quiet)
    except OSError as e:
        print(f'[ERROR] cannot open port {a.port} ({e}). Is an older demo window still open?', file=sys.stderr)
        return 1
    info = srv.tts.status()
    print(f'Touchless Kitchen demo: http://localhost:{a.port}/index.html', flush=True)
    print('TTS provider: ' + info['provider'] + ' | tiers: ' + (', '.join(info['tiers']) or 'none')
          + ' | Doubao key present: ' + str(info['hasDoubaoKey'])
          + ' | edge-tts installed: ' + str(info['edgeAvailable']) + ' | browser voice = last fallback', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
