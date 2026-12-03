// Touchless Kitchen Interface — speech in/out adapters (browser).
//
// createVoiceEngine(): Web Speech API recognition -> voice_parser -> action.
// createTTS():         speechSynthesis wrapper reporting idle/speaking/paused/muted.
//
// Neither function throws when the API is missing: the engine reports status
// 'unsupported' and submit() (the simulated voice bar) keeps working, so the
// UI path from transcript to action is identical with or without a microphone.

import { parseCommand } from './voice_parser.js';

export const VOICE_STATUSES = Object.freeze(['unsupported', 'idle', 'listening', 'error', 'denied']);

const RESTART_DELAY_MS = 300;
const MAX_SOFT_ERRORS = 3; // consecutive unknown errors before auto-restart gives up

const ERROR_MESSAGES = {
  network: 'Speech service unreachable (network/VPN) — use the simulated voice bar',
  'not-allowed': 'Microphone permission denied — allow the mic in the address bar, or use the simulated voice bar',
  'service-not-allowed': 'Speech recognition blocked by the browser — use the simulated voice bar',
  'audio-capture': 'No microphone found — plug one in, or use the simulated voice bar',
  'language-not-supported': 'English (US) speech recognition is not available in this browser',
  'bad-grammar': 'Speech recognition error (grammar)',
};

/**
 * @param {{onInterim?:(t:string)=>void, onFinal?:(t:string)=>void,
 *          onCommand?:(action:object)=>void, onStatus?:(status:string, message?:string)=>void,
 *          getContext?:()=>object, lang?:string}} cb
 */
export function createVoiceEngine({ onInterim, onFinal, onCommand, onStatus, getContext, lang = 'en-US' } = {}) {
  const Ctor = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  const isSupported = Boolean(Ctor);
  let status = isSupported ? 'idle' : 'unsupported';
  let message = isSupported ? '' : 'Voice recognition is not supported in this browser — use Chrome or the simulated voice bar';
  let enabled = false;
  let running = false;
  let restartTimer = null;
  let softErrors = 0;
  let rec = null;

  const setStatus = (s, msg = '') => {
    status = s;
    message = msg;
    try { onStatus?.(s, msg); } catch (e) { console.error(e); }
  };

  /** Same path for real recognition and the simulated voice bar. */
  function submit(transcript) {
    const text = String(transcript ?? '').trim();
    if (!text) return null;
    try { onFinal?.(text); } catch (e) { console.error(e); }
    let ctx = {};
    try { ctx = getContext?.() ?? {}; } catch (e) { console.error(e); }
    const action = parseCommand(text, ctx);
    if (action.type === 'TIMER_ADD' && !Number.isFinite(action.now)) action.now = Date.now();
    try { onCommand?.(action); } catch (e) { console.error(e); }
    return action;
  }

  function build() {
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 1;

    r.onstart = () => {
      running = true;
      softErrors = 0;
      setStatus('listening');
    };
    r.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) submit(text);
        else interim += text;
      }
      if (interim) {
        try { onInterim?.(interim.trim()); } catch (e) { console.error(e); }
      }
    };
    r.onerror = (ev) => {
      const code = ev.error;
      if (code === 'no-speech' || code === 'aborted') return; // silent; onend restarts
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        enabled = false;
        setStatus('denied', ERROR_MESSAGES[code]);
        return;
      }
      if (code === 'network' || code === 'audio-capture' || code === 'language-not-supported') {
        enabled = false; // restarting would only fail again every 300 ms
        setStatus('error', ERROR_MESSAGES[code]);
        return;
      }
      softErrors += 1;
      if (softErrors >= MAX_SOFT_ERRORS) enabled = false;
      setStatus('error', ERROR_MESSAGES[code] || `Speech recognition error: ${code}`);
    };
    r.onend = () => {
      running = false;
      if (enabled) {
        clearTimeout(restartTimer);
        restartTimer = setTimeout(() => { if (enabled) safeStart(); }, RESTART_DELAY_MS);
      } else if (status === 'listening') {
        setStatus('idle');
      }
    };
    return r;
  }

  function safeStart() {
    if (!isSupported) return false;
    try {
      if (!rec) rec = build();
      if (!running) rec.start();
      return true;
    } catch (e) {
      // InvalidStateError = already started; anything else is reported.
      if (e?.name === 'InvalidStateError') return true;
      setStatus('error', `Could not start speech recognition: ${e?.message ?? e}`);
      return false;
    }
  }

  function start() {
    if (!isSupported) {
      setStatus('unsupported', message);
      return false;
    }
    enabled = true;
    softErrors = 0;
    return safeStart();
  }

  function stop() {
    enabled = false;
    clearTimeout(restartTimer);
    if (rec && running) {
      try { rec.stop(); } catch { /* not running */ }
    }
    if (isSupported) setStatus('idle');
  }

  return {
    start,
    stop,
    submit,
    isSupported,
    get status() { return status; },
    get message() { return message; },
    get enabled() { return enabled; },
  };
}

// ------------------------------------------------------------------ text to speech
//
// V10: createTTS() speaks through three tiers.
//   1-2. tools/demo_server.py: POST /api/tts -> MP3 (Doubao-Seed-TTS-3.0 when a key is configured,
//        otherwise edge-tts neural voices). Detected without any 404: the page's own HEAD response
//        must carry X-Kitchen-TTS, so GitHub Pages / `python -m http.server` silently skip it.
//   3.   the browser's SpeechSynthesis with the most natural installed voice (rankVoice / pickVoice).
// A remote failure (503, network, decode error) falls back to tier 3 for that utterance.

const MAX_CHUNK = 180; // Chrome may cut off long utterances (~15 s); speak sentence chunks.

export function splitForSpeech(text) {
  // Latin punctuation needs a following space; Chinese 。！？； ends a sentence on its own.
  const sentences = String(text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?;:])\s+|(?<=[。！？；])\s*/);
  const out = [];
  for (const s of sentences) {
    if (!s) continue;
    if (s.length <= MAX_CHUNK) { out.push(s); continue; }
    let buf = '';
    for (const w of s.split(/(?<=,)\s+|\s+/)) {
      if ((buf + ' ' + w).trim().length > MAX_CHUNK && buf) { out.push(buf.trim()); buf = ''; }
      buf += ' ' + w;
    }
    if (buf.trim()) out.push(buf.trim());
  }
  return out;
}

export const TTS_BACKENDS = Object.freeze(['doubao', 'edge', 'browser', 'idle']);
const PROBE_TIMEOUT_MS = 1500;
const REMOTE_TIMEOUT_MS = 20000;
const REMOTE_MAX_TEXT = 1000; // server limit
const BLOB_CACHE_MAX = 40;

const normLang = (v) => String(v?.lang || '').replace('_', '-').toLowerCase();

/**
 * How natural a SpeechSynthesis voice sounds for `kind` ('en' | 'zh'); higher is better, -1 = wrong language.
 * Neural "Online (Natural)" / Google voices beat the robotic local SAPI voices (e.g. Microsoft David).
 */
export function rankVoice(v, kind = 'en') {
  const lang = normLang(v);
  const name = String(v?.name || '');
  const natural = /natural|online|neural/i.test(name);
  if (kind === 'zh') {
    const hk = lang === 'zh-hk' || lang.startsWith('yue') || lang.startsWith('zh-yue');
    if (/HiuMaan|HiuGaai/i.test(name) && /online|natural/i.test(name)) return /HiuMaan/i.test(name) ? 101 : 100;
    if (/^Google/i.test(name) && (hk || /粵|粤|cantonese/i.test(name))) return 90;
    if (hk) return natural ? 80 : 60;
    if (lang === 'zh-tw' || lang.startsWith('zh-hant')) return natural ? 45 : 40;
    if (lang === 'zh-cn' || lang.startsWith('zh-hans')) return natural ? 25 : 20;
    if (lang.startsWith('zh') || lang.startsWith('cmn')) return 10;
    return -1;
  }
  if (!lang.startsWith('en')) return -1;
  const star = /Microsoft (Ava|Aria|Jenny)/i.exec(name);
  if (star && /online|natural/i.test(name)) return 100 + ['jenny', 'aria', 'ava'].indexOf(star[1].toLowerCase());
  if (/^Google US English/i.test(name)) return 90;
  if (lang === 'en-us') return natural ? 80 : 60;
  if (lang === 'en-gb') return natural ? 45 : 40;
  return natural ? 25 : 20;
}

/** Pure: best voice of `voices` for 'en' or 'zh' (first one wins a tie), or null. */
export function pickVoice(voices, kind = 'en') {
  let best = null;
  let bestScore = -1;
  for (const v of voices || []) {
    const s = rankVoice(v, kind);
    if (s > bestScore) { best = v; bestScore = s; }
  }
  return best;
}

/**
 * @param {{onStatus?:(status:'speaking'|'paused'|'idle'|'muted')=>void, lang?:string,
 *          fetchImpl?:Function|null, AudioCtor?:Function|null, synth?:object|null, Utter?:Function|null,
 *          probeUrl?:string|null, apiBase?:string}} opts
 * The last six are test seams; they default to the browser globals (probeUrl = this page).
 */
export function createTTS({ onStatus, lang = 'en-US', fetchImpl, AudioCtor, synth: synthOpt, Utter: UtterOpt, probeUrl, apiBase = '' } = {}) {
  const win = typeof window !== 'undefined' ? window : null;
  const synth = synthOpt !== undefined ? synthOpt : (win?.speechSynthesis ?? null);
  const Utter = UtterOpt !== undefined ? UtterOpt : (win?.SpeechSynthesisUtterance ?? null);
  const fetchFn = fetchImpl !== undefined ? fetchImpl : (win && typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const AudioC = AudioCtor !== undefined ? AudioCtor : (win?.Audio ?? null);
  const synthOk = Boolean(synth && Utter);
  let rate = 1.0;
  let muted = false;
  let status = 'idle';
  let voice = null;
  let zhVoice = null; // best zh-HK > zh-TW > zh-CN voice (null = none installed → caller falls back to English)
  let generation = 0; // invalidates callbacks of cancelled / superseded utterances
  let backend = 'idle';
  let current = null; // { gen, mode: 'remote'|'browser', audio, abort, paused, fail }
  const remote = { available: false, provider: null, voices: { en: null, yue: null } };
  const blobs = new Map(); // LRU of synthesized clips: key -> { url, provider }

  const report = (s) => {
    if (s === status) return;
    status = s;
    try { onStatus?.(s); } catch (e) { console.error(e); }
  };

  function pickVoices() {
    if (!synthOk) return;
    let voices = [];
    try { voices = synth.getVoices?.() || []; } catch { /* not ready */ }
    voice = pickVoice(voices, 'en');
    zhVoice = pickVoice(voices, 'zh');
  }
  if (synthOk) {
    pickVoices();
    try { synth.addEventListener?.('voiceschanged', pickVoices); } catch { /* old browsers */ }
  }

  // ---- demo-server probe (non-blocking; never logs an error when the server is absent)
  async function probe() {
    let url = probeUrl;
    if (url === undefined) {
      const loc = win?.location;
      url = loc && /^https?:$/.test(loc.protocol) ? (loc.pathname || '/') : null;
    }
    if (!fetchFn || !AudioC || !url) return false;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), PROBE_TIMEOUT_MS);
    try {
      const head = await fetchFn(url, { method: 'HEAD', cache: 'no-store', signal: ctrl?.signal });
      if (!head?.ok || !head.headers?.get?.('X-Kitchen-TTS')) return false;
      const res = await fetchFn(`${apiBase}/api/tts/status`, { cache: 'no-store', signal: ctrl?.signal });
      if (!res?.ok) return false;
      const st = await res.json();
      if (st?.ok && (st.provider === 'doubao' || st.provider === 'edge')) {
        remote.available = true;
        remote.provider = st.provider;
        remote.voices = { en: st.voices?.en ?? null, yue: st.voices?.yue ?? null };
      }
    } catch { /* no demo server (GitHub Pages, http.server, timeout): stay on SpeechSynthesis */ }
    finally { clearTimeout(timer); }
    return remote.available;
  }
  const ready = probe().then((ok) => {
    if (backend === 'idle') backend = ok ? remote.provider : (synthOk ? 'browser' : 'idle');
    return ok;
  });

  function remember(key, entry) {
    blobs.set(key, entry);
    while (blobs.size > BLOB_CACHE_MAX) {
      const oldest = blobs.keys().next().value;
      try { URL.revokeObjectURL(blobs.get(oldest).url); } catch { /* ignore */ }
      blobs.delete(oldest);
    }
  }
  function forget(key) {
    const e = blobs.get(key);
    if (!e) return;
    blobs.delete(key);
    try { URL.revokeObjectURL(e.url); } catch { /* ignore */ }
  }

  function stopCurrent() {
    const c = current;
    current = null;
    if (c?.abort) { try { c.abort.abort(); } catch { /* ignore */ } }
    if (c?.audio) {
      c.audio.onplaying = null; c.audio.onended = null; c.audio.onerror = null;
      try { c.audio.pause(); } catch { /* ignore */ }
    }
    if (synthOk) synth.cancel();
  }

  function play(c) {
    try {
      const p = c.audio.play();
      p?.catch?.((e) => { if (e?.name !== 'AbortError') c.fail(); });
    } catch { c.fail(); }
  }

  // ---- tier 3: browser SpeechSynthesis
  function speakBrowser(text, zh, gen) {
    if (!synthOk) { report('idle'); return false; }
    const chunks = splitForSpeech(text);
    if (!chunks.length) { report('idle'); return false; }
    if (!voice || (zh && !zhVoice)) pickVoices();
    const v = zh && zhVoice ? zhVoice : voice;
    current = { gen, mode: 'browser' };
    backend = 'browser';
    chunks.forEach((chunk, i) => {
      const u = new Utter(chunk);
      u.lang = v?.lang || (zh ? 'zh-HK' : lang);
      if (v) u.voice = v;
      u.rate = rate;
      u.pitch = 1;
      u.volume = 1;
      if (i === 0) u.onstart = () => { if (gen === generation) report('speaking'); };
      if (i === chunks.length - 1) u.onend = () => { if (gen === generation) report('idle'); };
      u.onerror = (ev) => {
        if (gen !== generation) return;
        if (ev?.error === 'interrupted' || ev?.error === 'canceled') return;
        report('idle');
      };
      synth.speak(u);
    });
    // Chrome sometimes starts paused after a previous pause(); kick it.
    if (synth.paused) synth.resume();
    report('speaking');
    return true;
  }

  function fallback(text, zh, gen) {
    if (gen !== generation) return;
    current = null;
    speakBrowser(text, zh, gen);
  }

  // ---- tiers 1-2: demo server
  async function speakRemote(text, zh, gen) {
    const l = zh ? 'yue' : 'en';
    const r = Math.min(2, Math.max(0.5, rate));
    const key = `${l}|${r.toFixed(2)}|${text}`;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const c = { gen, mode: 'remote', audio: null, abort: ctrl, paused: false, fail: () => {} };
    current = c;
    let timer = null;
    try {
      let entry = blobs.get(key);
      if (entry) { blobs.delete(key); blobs.set(key, entry); } // LRU touch
      else {
        timer = setTimeout(() => ctrl?.abort(), REMOTE_TIMEOUT_MS);
        const res = await fetchFn(`${apiBase}/api/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, lang: l, rate: r }),
          signal: ctrl?.signal,
        });
        if (gen !== generation) return;
        if (!res?.ok) throw new Error(`TTS server ${res?.status}`);
        const blob = await res.blob();
        if (gen !== generation) return;
        entry = { url: URL.createObjectURL(blob), provider: res.headers?.get?.('X-TTS-Provider') || remote.provider };
        remember(key, entry);
      }
      if (gen !== generation) return;
      const audio = new AudioC(entry.url);
      c.audio = audio;
      let failed = false;
      c.fail = () => {
        if (failed || gen !== generation) return;
        failed = true;
        forget(key);
        fallback(text, zh, gen);
      };
      audio.onplaying = () => { if (gen === generation) { backend = entry.provider; report('speaking'); } };
      audio.onended = () => { if (gen === generation) { current = null; report('idle'); } };
      audio.onerror = () => c.fail();
      if (!c.paused) play(c);
    } catch {
      fallback(text, zh, gen); // superseded/cancelled utterances return inside (gen check)
    } finally {
      clearTimeout(timer);
    }
  }

  function cancel() {
    generation += 1;
    stopCurrent();
    report(muted ? 'muted' : 'idle');
  }

  /** Can Chinese be spoken? (demo server: always; browser: a zh voice is installed — re-checks once) */
  function hasChinese() {
    if (remote.available) return true;
    if (!synthOk) return false;
    if (!zhVoice) pickVoices();
    return Boolean(zhVoice);
  }

  /** speak(text) in English; speak(text, {zh:true}) in Cantonese / Chinese (caller checks hasChinese()). */
  function speak(text, { zh = false } = {}) {
    if (!synthOk && !remote.available) return false;
    generation += 1;
    const gen = generation;
    stopCurrent(); // never queue on top of an old step
    if (muted) { report('muted'); return false; }
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) { report('idle'); return false; }
    if (remote.available && clean.length <= REMOTE_MAX_TEXT) {
      speakRemote(clean, zh, gen);
      report('speaking');
      return true;
    }
    return speakBrowser(clean, zh, gen);
  }

  function pause() {
    if (muted) return;
    const c = current;
    if (c?.mode === 'remote') {
      c.paused = true;
      try { c.audio?.pause(); } catch { /* ignore */ }
      report('paused');
      return;
    }
    if (synthOk && synth.speaking) { synth.pause(); report('paused'); }
  }

  function resume() {
    if (muted) return;
    const c = current;
    if (c?.mode === 'remote') {
      if (!c.paused && status !== 'paused') return;
      c.paused = false;
      if (c.audio) play(c);
      report('speaking');
      return;
    }
    if (synthOk && (synth.paused || status === 'paused')) { synth.resume(); report('speaking'); }
  }

  function setRate(r) {
    const n = Number(r);
    if (Number.isFinite(n) && n > 0.3 && n < 3) rate = n;
  }

  function setMuted(b) {
    muted = Boolean(b);
    if (muted) { generation += 1; stopCurrent(); report('muted'); }
    else report('idle');
  }

  return {
    speak, cancel, pause, resume, setRate, setMuted, hasChinese,
    /** Promise<boolean>: resolves once the demo-server probe has finished (true = tiers 1-2 usable). */
    ready,
    get isSupported() { return synthOk || remote.available; },
    get status() { return status; },
    get rate() { return rate; },
    /** 'doubao' | 'edge' | 'browser' | 'idle' (probe pending / nothing available) */
    get backend() { return backend; },
    get voiceName() { return remote.available ? remote.voices.en : (voice?.name ?? null); },
    get zhVoiceName() { return remote.available ? remote.voices.yue : (zhVoice?.name ?? null); },
  };
}
