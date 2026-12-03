// V10: natural-voice ranking (tier 3) and the remote-TTS generation guard (tiers 1-2), no browser needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTTS, createVoiceEngine, extractBargeIn, recoverSpokenCommand, pickVoice, rankVoice } from '../js/voice_engine.js';

const V = (name, lang, localService = false) => ({ name, lang, localService });
const DAVID = V('Microsoft David - English (United States)', 'en-US', true);
const ZIRA = V('Microsoft Zira - English (United States)', 'en-US', true);
const GOOGLE_US = V('Google US English', 'en-US');
const GOOGLE_UK = V('Google UK English Female', 'en-GB');
const AVA = V('Microsoft Ava Online (Natural) - English (United States)', 'en-US');
const ARIA = V('Microsoft Aria Online (Natural) - English (United States)', 'en-US');

test('pickVoice: natural voices beat the robotic local SAPI voice (no localService preference)', () => {
  assert.equal(pickVoice([DAVID, ZIRA, GOOGLE_UK, GOOGLE_US], 'en'), GOOGLE_US);
  assert.equal(pickVoice([DAVID, GOOGLE_US, AVA], 'en'), AVA);
  assert.equal(pickVoice([ARIA, DAVID, AVA], 'en'), AVA);
  assert.ok(rankVoice(AVA, 'en') > rankVoice(DAVID, 'en'));
  assert.ok(rankVoice(GOOGLE_US, 'en') > rankVoice(DAVID, 'en'));
  assert.equal(pickVoice([V('Some Online (Natural) voice', 'en-US'), DAVID], 'en').name, 'Some Online (Natural) voice');
  assert.equal(pickVoice([DAVID], 'en'), DAVID);
  assert.equal(pickVoice([V('Hazel', 'en-GB'), V('X', 'en-AU')], 'en').name, 'Hazel');
  assert.equal(pickVoice([V('Amelie', 'fr-FR')], 'en'), null);
  assert.equal(pickVoice([], 'en'), null);
  assert.equal(pickVoice([V('Underscore', 'en_US'), V('GB', 'en-GB')], 'en').name, 'Underscore');
});

test('pickVoice zh: HiuMaan Natural > Google Cantonese > zh-HK > zh-TW > zh-CN', () => {
  const huihui = V('Microsoft Huihui - Chinese (Simplified, PRC)', 'zh-CN', true);
  const hanhan = V('Microsoft Hanhan - Chinese (Traditional, Taiwan)', 'zh-TW', true);
  const tracy = V('Microsoft Tracy - Chinese (Traditional, Hong Kong S.A.R.)', 'zh-HK', true);
  const google = V('Google 粵語（香港）', 'zh-HK');
  const hiumaan = V('Microsoft HiuMaan Online (Natural) - Chinese (Hong Kong)', 'zh-HK');
  const all = [huihui, hanhan, tracy, google, hiumaan];
  assert.equal(pickVoice(all, 'zh'), hiumaan);
  assert.equal(pickVoice(all.slice(0, 4), 'zh'), google);
  assert.equal(pickVoice(all.slice(0, 3), 'zh'), tracy);
  assert.equal(pickVoice(all.slice(0, 2), 'zh'), hanhan);
  assert.equal(pickVoice([huihui, DAVID], 'zh'), huihui);
  assert.equal(pickVoice([V('Cantonese', 'yue-HK'), hanhan], 'zh').name, 'Cantonese');
  assert.equal(pickVoice([DAVID], 'zh'), null);
});

// ---------------------------------------------------------------- remote tier fakes
const flush = () => new Promise((r) => setTimeout(r, 0));
const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };
const mp3 = (provider = 'edge') => new Response(new Uint8Array([0xff, 0xf3, 0x64, 0x00]),
  { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'X-TTS-Provider': provider } });

class FakeAudio {
  static all = [];
  constructor(src) { this.src = src; this.plays = 0; this.paused = true; FakeAudio.all.push(this); }
  play() { this.plays += 1; this.paused = false; queueMicrotask(() => this.onplaying?.()); return Promise.resolve(); }
  pause() { this.paused = true; }
}

function fakeServer({ head = true, provider = 'edge', ttsStatus = 200 } = {}) {
  const calls = [];
  const pending = [];
  const fetchImpl = (url, opts = {}) => {
    calls.push({ url, method: opts.method ?? 'GET' });
    if (opts.method === 'HEAD') {
      return Promise.resolve(new Response(null, { status: 200, headers: head ? { 'X-Kitchen-TTS': '1' } : {} }));
    }
    if (url.endsWith('/api/tts/status')) {
      return Promise.resolve(Response.json({ ok: true, provider, voices: { en: 'en-US-AvaMultilingualNeural', yue: 'zh-HK-HiuMaanNeural' } }));
    }
    const d = deferred();
    const body = JSON.parse(opts.body);
    let aborted = false;
    opts.signal?.addEventListener('abort', () => { aborted = true; });
    pending.push({ body, d, get aborted() { return aborted; } });
    if (ttsStatus !== 200) d.resolve(Response.json({ ok: false }, { status: ttsStatus }));
    return d.p; // deliberately ignores abort: a late response must still be dropped by the generation guard
  };
  return { fetchImpl, calls, pending };
}

function fakeSynth() {
  const spoken = [];
  return {
    spoken,
    synth: { speak: (u) => spoken.push(u), cancel() {}, pause() {}, resume() {}, getVoices: () => [DAVID, AVA], paused: false, speaking: false },
    Utter: class { constructor(t) { this.text = t; } },
  };
}

test('remote TTS: probe finds the demo server, rapid speaks never overlap (generation guard + abort)', async () => {
  FakeAudio.all = [];
  const srv = fakeServer();
  const statuses = [];
  const tts = createTTS({ onStatus: (s) => statuses.push(s), fetchImpl: srv.fetchImpl, AudioCtor: FakeAudio, synth: null, Utter: null, probeUrl: '/index.html' });
  assert.equal(tts.backend, 'idle');
  assert.equal(await tts.ready, true);
  assert.equal(tts.backend, 'edge');
  assert.equal(tts.isSupported, true);
  assert.equal(tts.hasChinese(), true);
  assert.equal(tts.voiceName, 'en-US-AvaMultilingualNeural');

  assert.equal(tts.speak('Step one.'), true);
  assert.equal(tts.speak('Step two.'), true);
  assert.equal(srv.pending.length, 2);
  assert.equal(srv.pending[0].aborted, true, 'superseded request is aborted');
  assert.equal(srv.pending[1].aborted, false);
  srv.pending[1].d.resolve(mp3());
  await flush(); await flush();
  srv.pending[0].d.resolve(mp3()); // late answer for the old step
  await flush(); await flush();
  assert.equal(FakeAudio.all.length, 1, 'only the newest step creates audio');
  assert.equal(FakeAudio.all[0].plays, 1);
  assert.deepEqual(srv.pending[1].body, { text: 'Step two.', lang: 'en', rate: 1 });
  assert.equal(tts.status, 'speaking');

  tts.pause();
  assert.equal(FakeAudio.all[0].paused, true);
  assert.equal(tts.status, 'paused');
  tts.resume();
  assert.equal(tts.status, 'speaking');
  FakeAudio.all[0].onended();
  assert.equal(tts.status, 'idle');

  // same text again: served from the in-memory blob LRU, no new POST
  tts.speak('Step two.');
  await flush(); await flush();
  assert.equal(srv.pending.length, 2);
  assert.equal(FakeAudio.all.length, 2);
  tts.cancel();
  assert.equal(FakeAudio.all[1].paused, true);
  assert.equal(tts.status, 'idle');

  // Cantonese uses lang "yue"; mute stops everything
  tts.speak('加入米飯。', { zh: true });
  assert.equal(srv.pending[2].body.lang, 'yue');
  tts.setMuted(true);
  srv.pending[2].d.resolve(mp3());
  await flush(); await flush();
  assert.equal(FakeAudio.all.length, 2);
  assert.equal(tts.status, 'muted');
  assert.ok(!statuses.includes('error'));
});

test('remote TTS: a 503 falls back to SpeechSynthesis for that utterance', async () => {
  FakeAudio.all = [];
  const srv = fakeServer({ ttsStatus: 503 });
  const sp = fakeSynth();
  const tts = createTTS({ fetchImpl: srv.fetchImpl, AudioCtor: FakeAudio, synth: sp.synth, Utter: sp.Utter, probeUrl: '/' });
  assert.equal(await tts.ready, true);
  tts.speak('Add the rice.');
  await flush(); await flush();
  assert.equal(FakeAudio.all.length, 0);
  assert.deepEqual(sp.spoken.map((u) => u.text), ['Add the rice.']);
  assert.equal(sp.spoken[0].voice, AVA, 'fallback uses the most natural installed voice');
  assert.equal(tts.backend, 'browser');
});

test('no demo server (GitHub Pages / http.server): HEAD without X-Kitchen-TTS, no /api request, browser tier', async () => {
  const srv = fakeServer({ head: false });
  const sp = fakeSynth();
  const tts = createTTS({ fetchImpl: srv.fetchImpl, AudioCtor: FakeAudio, synth: sp.synth, Utter: sp.Utter, probeUrl: '/cs3483/' });
  assert.equal(await tts.ready, false);
  assert.deepEqual(srv.calls.map((c) => c.method), ['HEAD']);
  assert.equal(tts.backend, 'browser');
  assert.equal(tts.voiceName, AVA.name);
  tts.speak('Next step.');
  assert.equal(sp.spoken.length, 1);
  assert.equal(srv.calls.length, 1);
});

test('createTTS without any browser API stays inert (Node default)', async () => {
  const tts = createTTS();
  assert.equal(await tts.ready, false);
  assert.equal(tts.isSupported, false);
  assert.equal(tts.speak('x'), false);
  assert.equal(tts.backend, 'idle');
});

test('V11 static voice pack: instant playback with playbackRate, no POST /api/tts, works without server, dynamic falls through', async () => {
  FakeAudio.all = [];
  const srv = fakeServer({ head: false });
  const packManifest = {
    version: 1,
    provider: 'edge',
    voices: { en: 'en-US-EmmaMultilingualNeural', yue: 'zh-HK-HiuGaaiNeural' },
    clips: {
      'en|Step 1 of 8. Beat the eggs.': 'assets/tts/en/abc123.mp3',
      'yue|第 1 步，共 8 步。打蛋。': 'assets/tts/yue/def456.mp3',
    },
  };
  const fetchImpl = (url, opts = {}) => {
    if (String(url).endsWith('manifest.json')) {
      return Promise.resolve(Response.json(packManifest));
    }
    return srv.fetchImpl(url, opts);
  };
  const sp = fakeSynth();
  const tts = createTTS({
    fetchImpl,
    AudioCtor: FakeAudio,
    synth: sp.synth,
    Utter: sp.Utter,
    probeUrl: '/index.html',
    manifestUrl: 'assets/tts/manifest.json',
  });
  assert.equal(await tts.ready, true);
  assert.equal(tts.backend, 'pack');
  assert.equal(tts.hasChinese(), true, 'Cantonese available via static pack even without demo_server');
  assert.equal(tts.voiceName, 'en-US-EmmaMultilingualNeural');
  assert.equal(tts.zhVoiceName, 'zh-HK-HiuGaaiNeural');

  // Instant playback at 1.15x via native playbackRate (zero POST /api/tts calls)
  tts.setRate(1.15);
  assert.equal(tts.speak('Step 1 of 8. Beat the eggs.'), true);
  await flush();
  assert.equal(FakeAudio.all.length, 1);
  assert.equal(FakeAudio.all[0].src, 'assets/tts/en/abc123.mp3');
  assert.equal(FakeAudio.all[0].playbackRate, 1.15);
  assert.equal(srv.pending.length, 0);

  // Live speed update applies directly to active pack audio
  tts.setRate(0.9);
  assert.equal(FakeAudio.all[0].playbackRate, 0.9);

  // Cantonese static clip plays instantly too
  assert.equal(tts.speak('第 1 步，共 8 步。打蛋。', { zh: true }), true);
  await flush();
  assert.equal(FakeAudio.all.length, 2);
  assert.equal(FakeAudio.all[1].src, 'assets/tts/yue/def456.mp3');

  // Dynamic utterance not in manifest falls back to SpeechSynthesis when server absent
  tts.speak('2 minutes 14 seconds left on Step 3.');
  assert.equal(sp.spoken.length, 1);
  assert.equal(sp.spoken[0].text, '2 minutes 14 seconds left on Step 3.');
});

test('V11 slow-network race: speak() called before manifest.json resolves still plays static pack once loaded', async () => {
  FakeAudio.all = [];
  const d = deferred();
  const sp = fakeSynth();
  const fetchImpl = (url) => {
    if (String(url).endsWith('manifest.json')) return d.p;
    return Promise.resolve(new Response(null, { status: 200 }));
  };
  const tts = createTTS({
    fetchImpl,
    AudioCtor: FakeAudio,
    synth: sp.synth,
    Utter: sp.Utter,
    probeUrl: '/index.html',
    manifestUrl: 'assets/tts/manifest.json',
  });
  assert.equal(tts.hasChinese(), true, 'hasChinese stays optimistic while manifest is in flight');
  assert.equal(tts.speak('第 1 步，共 8 步。打蛋。', { zh: true }), true);
  assert.equal(sp.spoken.length, 0, 'does not prematurely fall back to robotic browser voice');
  d.resolve(Response.json({
    version: 1,
    provider: 'edge',
    voices: { en: 'en-US-EmmaMultilingualNeural', yue: 'zh-HK-HiuGaaiNeural' },
    clips: { 'yue|第 1 步，共 8 步。打蛋。': 'assets/tts/yue/def456.mp3' },
  }));
  await flush(); await flush();
  assert.equal(FakeAudio.all.length, 1);
  assert.equal(FakeAudio.all[0].src, 'assets/tts/yue/def456.mp3');
  assert.equal(sp.spoken.length, 0);
});

test('V12 voice barge-in helpers: extractBargeIn & recoverSpokenCommand handle speaker echo and rapid "stop next step"', () => {
  const speakingFocus = { screen: 'focus', ttsStatus: 'speaking' };
  const idleFocus = { screen: 'focus', ttsStatus: 'idle' };

  // Speaker echo + user shouting "stop" or "next step" mid-speech
  assert.equal(extractBargeIn('Step 1 of 8 beat the eggs in a bowl stop', speakingFocus), 'stop');
  assert.equal(extractBargeIn('simmer for 5 minutes next step', speakingFocus), 'next step');
  assert.equal(extractBargeIn('heat the oil over medium heat pause', speakingFocus), 'pause');
  assert.equal(extractBargeIn('beat the eggs in a bowl with a pinch of salt', speakingFocus), null);

  // Quiet-room fast exact commands vs prefix safety ("stop" must wait for "stop cooking" when silent)
  assert.equal(extractBargeIn('next step', idleFocus), 'next step');
  assert.equal(extractBargeIn('stop', idleFocus), null);

  // Compound rapid mashup "stop next step" and echo-polluted final recovery
  assert.equal(recoverSpokenCommand('stop next step', idleFocus).action.type, 'NEXT_STEP');
  assert.equal(recoverSpokenCommand('beat the eggs in a bowl stop', speakingFocus).action.type, 'TTS_STOP');
  assert.equal(recoverSpokenCommand('beat the eggs in a bowl stop', idleFocus, { recentlySpoke: true }).action.type, 'TTS_STOP');

  // Normal unrecognised commands remain UNRECOGNISED with suggestions intact
  assert.equal(recoverSpokenCommand('timmy', idleFocus).action.type, 'UNRECOGNISED');
  assert.equal(recoverSpokenCommand('heart recipes', { screen: 'home', ttsStatus: 'idle' }).action.type, 'UNRECOGNISED');
});

test('V12 live SpeechRecognition barge-in: interim "stop" interrupts TTS immediately, flushes echo, and accepts "next step" right away', async () => {
  class FakeRec {
    static inst = null;
    constructor() { FakeRec.inst = this; this.starts = 0; this.aborts = 0; }
    start() { this.starts += 1; this.onstart?.(); }
    abort() { this.aborts += 1; this.onend?.(); }
    stop() { this.onend?.(); }
    emit(transcript, isFinal) {
      this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript } }] });
    }
  }
  let ttsStatus = 'speaking';
  const actions = [];
  const statuses = [];
  const ve = createVoiceEngine({
    RecCtor: FakeRec,
    getContext: () => ({ screen: 'focus', ttsStatus }),
    onCommand: (a) => {
      actions.push(a.type);
      if (a.type === 'TTS_STOP') ttsStatus = 'idle';
    },
    onStatus: (s) => statuses.push(s),
  });
  ve.start();
  assert.deepEqual(statuses, ['listening']);

  // While TTS is reading aloud, interim catches speaker echo + user saying "stop"
  FakeRec.inst.emit('step one of eight beat the eggs stop', false);
  assert.deepEqual(actions, ['TTS_STOP'], 'fires TTS_STOP immediately on interim without waiting for isFinal');
  assert.equal(FakeRec.inst.aborts, 1, 'aborts recognizer to flush polluted echo buffer');

  // Stale echo final right during abort teardown is suppressed
  FakeRec.inst.emit('step one of eight beat the eggs stop', true);
  assert.deepEqual(actions, ['TTS_STOP']);

  // Fast 80 ms silent restart (no duplicate listening chime)
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(FakeRec.inst.starts, 2);
  assert.deepEqual(statuses, ['listening'], 'silent restart does not re-trigger listening chime');

  // Wait past 350 ms bargeInUntil guard and say "next step" via interim (no 2s isFinal delay)
  await new Promise((r) => setTimeout(r, 260));
  FakeRec.inst.emit('next step', false);
  await new Promise((r) => setTimeout(r, 230));
  assert.deepEqual(actions, ['TTS_STOP', 'NEXT_STEP'], 'next step executes cleanly right after stop');
  ve.stop();
});
