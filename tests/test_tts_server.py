"""Tests for tools/demo_server.py (run on Windows from the repo root):

    python -m unittest tests.test_tts_server -v

Offline tests mock the TTS tiers. LiveEdgeTTS talks to the real edge-tts service on port 8798
(skipped only when edge-tts is not installed).
"""
import base64
import http.client
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import demo_server as ds  # noqa: E402

FAKE_KEY = 'sk-FAKE-volc-key-must-never-leak-0123456789'
LOOP = '127.0.0.1'
_saved_env = {}


def setUpModule():
    for k in ds.DEFAULTS:  # tests decide every setting themselves
        if k in os.environ:
            _saved_env[k] = os.environ.pop(k)


def tearDownModule():
    os.environ.update(_saved_env)


def jl(obj):
    return (json.dumps(obj) + '\n').encode('utf-8')


def is_mp3(data):
    return data[:3] == b'ID3' or (len(data) > 1 and data[0] == 0xFF and (data[1] & 0xE0) == 0xE0)


class Running:
    """A demo server on a background thread (port 0 = any free port)."""

    def __init__(self, port=0, env_text=None):
        self.dir = tempfile.mkdtemp(prefix='tts_test_')
        env_path = os.path.join(self.dir, 'test.env')
        if env_text is not None:
            with open(env_path, 'w', encoding='utf-8') as f:
                f.write(env_text)
        self.cache = os.path.join(self.dir, 'cache')
        self.srv = ds.make_server(port, LOOP, env_path, self.cache, quiet=True)
        self.port = self.srv.server_address[1]
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()

    def req(self, method, path, body=None, timeout=60):
        conn = http.client.HTTPConnection(LOOP, self.port, timeout=timeout)
        headers = {}
        if body is not None:
            body = json.dumps(body, ensure_ascii=False).encode('utf-8')
            headers['Content-Type'] = 'application/json'
        conn.request(method, path, body=body, headers=headers)
        r = conn.getresponse()
        data = r.read()
        hdrs = {k.lower(): v for k, v in r.getheaders()}
        conn.close()
        return r.status, hdrs, data

    def close(self):
        self.srv.shutdown()
        self.srv.server_close()
        shutil.rmtree(self.dir, ignore_errors=True)


class DoubaoJsonl(unittest.TestCase):
    def test_ready_two_audio_final_gives_exact_bytes(self):
        a, b = b'ID3\x04\x00chunk-one', b'\xff\xfb\x90chunk-two'
        lines = [jl({'event': 'ready', 'session_id': 's1'}),
                 jl({'event': 'audio', 'audio': base64.b64encode(a).decode()}),
                 jl({'event': 'audio', 'audio': base64.b64encode(b).decode()}),
                 jl({'event': 'final', 'is_final': True, 'reason': 'TTS_STREAM_FINAL_REASON_CLOSED'})]
        self.assertEqual(ds.parse_doubao_jsonl(lines), a + b)
        self.assertEqual(ds.parse_doubao_jsonl([l.decode() for l in lines]), a + b)  # str lines too

    def test_error_event_raises(self):
        lines = [jl({'event': 'ready', 'session_id': 's1'}),
                 jl({'event': 'error', 'error': {'type': 'validation_error', 'code': 'InvalidVoice',
                                                 'message': 'voice not found', 'param': 'voice_id', 'request_id': 'r'}})]
        with self.assertRaises(ds.TTSError) as cm:
            ds.parse_doubao_jsonl(lines)
        self.assertIn('InvalidVoice', str(cm.exception))

    def test_no_audio_raises(self):
        with self.assertRaises(ds.TTSError):
            ds.parse_doubao_jsonl([jl({'event': 'ready'}), jl({'event': 'final', 'is_final': True})])

    def test_request_shape_and_http_error_hides_key(self):
        cfg = ds.EnvConfig(os.path.join(tempfile.gettempdir(), 'no-such-file.env'))
        os.environ['VOLC_API_KEY'] = FAKE_KEY
        try:
            seen = {}

            def ok_opener(req, timeout):
                seen['url'], seen['timeout'] = req.full_url, timeout
                seen['headers'] = {k.lower(): v for k, v in req.header_items()}
                seen['body'] = json.loads(req.data.decode('utf-8'))
                return io.BytesIO(jl({'event': 'audio', 'audio': base64.b64encode(b'ID3x').decode()})
                                  + jl({'event': 'final', 'is_final': True}))

            self.assertEqual(ds.doubao_synthesize('Hello', 'yue', 1.15, cfg, opener=ok_opener), b'ID3x')
            self.assertTrue(seen['url'].endswith('/multi_female_cantonesefemalevoicedb_4_v3_uranus_bigtts/streaming'))
            self.assertEqual(seen['timeout'], 15)
            self.assertEqual(seen['headers']['x-api-key'], FAKE_KEY)
            self.assertEqual(seen['body']['model_id'], 'doubao-seed-tts-3.0')
            self.assertEqual(seen['body']['language_code'], 'yue')
            self.assertEqual(seen['body']['voice_settings'], {'speed': 1.15, 'volume': 1.0, 'pitch': 0})
            self.assertEqual(seen['body']['output_format'], {'format': 'mp3', 'sample_rate': 24000, 'bit_rate': 64000})

            def bad_opener(req, timeout):
                body = jl({'event': 'error', 'error': {'type': 'auth', 'code': 'Unauthorized',
                                                       'message': 'bad key ' + FAKE_KEY}})
                raise urllib.error.HTTPError(req.full_url, 401, 'Unauthorized', {}, io.BytesIO(body))

            with self.assertRaises(ds.TTSError) as cm:
                ds.doubao_synthesize('Hello', 'en', 1.0, cfg, opener=bad_opener)
            self.assertIn('401', str(cm.exception))
            self.assertNotIn(FAKE_KEY, str(cm.exception))
        finally:
            os.environ.pop('VOLC_API_KEY', None)


class EnvLoader(unittest.TestCase):
    def test_bom_comments_quotes_reload_and_environ_wins(self):
        d = tempfile.mkdtemp()
        try:
            p = os.path.join(d, 'x.env')
            with open(p, 'w', encoding='utf-8-sig') as f:
                f.write('# comment\nVOLC_API_KEY="abc"\nTTS_PROVIDER=edge  # inline\n\nEDGE_VOICE_EN=\n')
            cfg = ds.EnvConfig(p)
            self.assertEqual(cfg.get('VOLC_API_KEY'), 'abc')
            self.assertEqual(cfg.get('TTS_PROVIDER'), 'edge')
            self.assertEqual(cfg.get('EDGE_VOICE_EN'), 'en-US-EmmaMultilingualNeural')  # empty -> default
            with open(p, 'w', encoding='utf-8') as f:
                f.write('VOLC_API_KEY=def\n')
            st = os.stat(p)
            os.utime(p, ns=(st.st_atime_ns, st.st_mtime_ns + 2_000_000_000))
            self.assertEqual(cfg.get('VOLC_API_KEY'), 'def')  # mtime reload
            os.environ['VOLC_API_KEY'] = 'from-env'
            self.assertEqual(cfg.get('VOLC_API_KEY'), 'from-env')
        finally:
            os.environ.pop('VOLC_API_KEY', None)
            shutil.rmtree(d, ignore_errors=True)

    def test_edge_rate(self):
        self.assertEqual([ds.edge_rate(r) for r in (1.0, 0.9, 1.15, 0.5, 2.0)], ['+0%', '-10%', '+15%', '-50%', '+100%'])


class StaticAndSecrets(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.s = Running(env_text=f'VOLC_API_KEY={FAKE_KEY}\nTTS_PROVIDER=auto\n')

    @classmethod
    def tearDownClass(cls):
        cls.s.close()

    def test_mime_types(self):
        for path, ctype in [('/index.html', 'text/html'), ('/js/app.js', 'application/javascript'),
                            ('/js/voice_engine.js', 'application/javascript')]:
            code, h, _ = self.s.req('GET', path)
            self.assertEqual(code, 200, path)
            self.assertTrue(h['content-type'].startswith(ctype), (path, h['content-type']))
            self.assertEqual(h.get('x-kitchen-tts'), '1')
        code, h, _ = self.s.req('HEAD', '/')
        self.assertEqual((code, h.get('x-kitchen-tts')), (200, '1'))

    def test_secrets_and_traversal_blocked(self):
        paths = ['/.env', '/.env.local', '/.env.example', '/.ENV', '/.env.', '/.env%20', '/%2eenv', '/.git/config',
                 '/.git%5cconfig', '/.gitignore', '/tmp/put.py', '/TMP/put.py', '/js/../.git/config',
                 '/js/%2e%2e/.git/config', '/..%2f..%2fWindows/win.ini', '/%2e%2e/%2e%2e/Windows/win.ini',
                 '/js%5c..%5c.git%5cconfig', '/index.html::$DATA', '/.git/', '/tmp/', '/js/']
        for p in paths:
            code, _, body = self.s.req('GET', p)
            self.assertIn(code, (403, 404), p)
            self.assertNotIn(b'[core]', body, p)
            self.assertNotIn(FAKE_KEY.encode(), body, p)
        for p in ['/.env', '/.env.local', '/tmp/x', '/a/.git/b', '/..', '/x:y']:
            self.assertTrue(ds.is_blocked(p), p)
        for p in ['/index.html', '/js/app.js', '/assets/x.jpg', '/']:
            self.assertFalse(ds.is_blocked(p), p)

    def test_status_never_contains_key(self):
        code, h, body = self.s.req('GET', '/api/tts/status')
        self.assertEqual(code, 200)
        self.assertEqual(h.get('cache-control'), 'no-store')
        self.assertNotIn(FAKE_KEY.encode(), body)
        st = json.loads(body)
        self.assertEqual(st['provider'], 'doubao')
        self.assertTrue(st['hasDoubaoKey'])
        self.assertEqual(set(st['voices']), {'en', 'yue'})


class TierLogic(unittest.TestCase):
    def setUp(self):
        self.s = Running(env_text=f'VOLC_API_KEY={FAKE_KEY}\n')
        self.calls = []
        tts = self.s.srv.tts

        def doubao_fails(text, lang, rate, cfg):
            self.calls.append(('doubao', text, lang, rate))
            raise ds.TTSError('doubao HTTP 401: bad key ' + FAKE_KEY)

        def edge_ok(text, lang, rate, cfg):
            self.calls.append(('edge', text, lang, rate))
            return b'ID3' + b'\x00' * 6000

        tts.synthesizers = {'doubao': doubao_fails, 'edge': edge_ok}
        tts.edge_available = True

    def tearDown(self):
        self.s.close()

    def test_doubao_error_falls_back_to_edge_then_cache_hit(self):
        body = {'text': 'Add the rice.', 'lang': 'en', 'rate': 1.0}
        code, h, data = self.s.req('POST', '/api/tts', body)
        self.assertEqual((code, h['x-tts-provider'], h['x-tts-cache'], h['content-type']), (200, 'edge', 'miss', 'audio/mpeg'))
        self.assertEqual(h.get('cache-control'), 'no-store')
        self.assertNotIn(FAKE_KEY.encode(), data)
        code, h, data2 = self.s.req('POST', '/api/tts', body)
        self.assertEqual((code, h['x-tts-provider'], h['x-tts-cache']), (200, 'edge', 'hit'))
        self.assertEqual(data2, data)
        self.assertEqual([c[0] for c in self.calls], ['doubao', 'edge'])  # cache hit: no network at all
        self.assertEqual(len([f for f in os.listdir(self.s.cache) if f.endswith('.mp3')]), 1)
        # a new sentence within the cooldown skips the failed Doubao tier (no 15 s wait per step)
        code, h, _ = self.s.req('POST', '/api/tts', {'text': 'Stir.', 'lang': 'en'})
        self.assertEqual((code, h['x-tts-provider']), (200, 'edge'))
        self.assertEqual([c[0] for c in self.calls], ['doubao', 'edge', 'edge'])

    def test_validation_and_rate_clamp(self):
        self.assertEqual(self.s.req('POST', '/api/tts', {'text': 'x', 'lang': 'fr'})[0], 400)
        self.assertEqual(self.s.req('POST', '/api/tts', {'text': 'x' * 1001, 'lang': 'en'})[0], 400)
        self.assertEqual(self.s.req('POST', '/api/tts', {'text': '  ', 'lang': 'en'})[0], 400)
        code, _, _ = self.s.req('POST', '/api/tts', {'text': 'Fast', 'lang': 'en', 'rate': 9})
        self.assertEqual(code, 200)
        self.assertEqual(self.calls[-1], ('edge', 'Fast', 'en', 2.0))

    def test_cooldown_expires(self):
        self.s.srv.tts.cooldown['doubao'] = 0  # expired
        self.s.req('POST', '/api/tts', {'text': 'Again.', 'lang': 'en'})
        self.assertEqual([c[0] for c in self.calls], ['doubao', 'edge'])

    def test_provider_doubao_only_gives_503_without_leaking(self):
        os.environ['TTS_PROVIDER'] = 'doubao'
        try:
            code, h, data = self.s.req('POST', '/api/tts', {'text': 'Hi', 'lang': 'en'})
        finally:
            os.environ.pop('TTS_PROVIDER', None)
        self.assertEqual(code, 503)
        self.assertTrue(h['content-type'].startswith('application/json'))
        self.assertNotIn(FAKE_KEY.encode(), data)

    def test_off_gives_503(self):
        os.environ['TTS_PROVIDER'] = 'off'
        try:
            code, _, data = self.s.req('POST', '/api/tts', {'text': 'Hi', 'lang': 'en'})
            st = json.loads(self.s.req('GET', '/api/tts/status')[2])
        finally:
            os.environ.pop('TTS_PROVIDER', None)
        self.assertEqual(code, 503)
        self.assertEqual((st['ok'], st['provider']), (False, 'off'))


@unittest.skipIf(ds.edge_tts is None, 'edge-tts not installed')
class LiveEdgeTTS(unittest.TestCase):
    """Real network: edge-tts neural voices through the server on port 8798 (no key -> edge tier)."""

    @classmethod
    def setUpClass(cls):
        cls.s = Running(port=8798, env_text='TTS_PROVIDER=auto\n')

    @classmethod
    def tearDownClass(cls):
        cls.s.close()

    def check(self, text, lang):
        body = {'text': text, 'lang': lang, 'rate': 1.0}
        code, h, data = self.s.req('POST', '/api/tts', body, timeout=60)
        self.assertEqual(code, 200, data[:200])
        self.assertEqual(h['content-type'], 'audio/mpeg')
        self.assertEqual(h['x-tts-provider'], 'edge')
        self.assertEqual(h['x-tts-cache'], 'miss')
        self.assertGreater(len(data), 5000)
        self.assertTrue(is_mp3(data), data[:4])
        code2, h2, data2 = self.s.req('POST', '/api/tts', body, timeout=60)
        self.assertEqual((code2, h2['x-tts-cache']), (200, 'hit'))
        self.assertEqual(data2, data)
        print(f'\nLIVE edge {lang}: {len(data)} bytes, header {data[:3]!r}, 2nd call X-TTS-Cache={h2["x-tts-cache"]}',
              file=sys.stderr)

    def test_status_is_edge(self):
        st = json.loads(self.s.req('GET', '/api/tts/status')[2])
        self.assertEqual((st['provider'], st['hasDoubaoKey'], st['edgeAvailable']), ('edge', False, True))

    def test_english(self):
        self.check('Add the rice and stir for 5 minutes.', 'en')

    def test_cantonese(self):
        self.check('加入米飯，翻炒 5 分鐘。', 'yue')


if __name__ == '__main__':
    unittest.main(verbosity=2)
