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
const BARGE_RESTART_MS = 80; // quick silent mic flush after interim barge-in
const INTERIM_STABLE_MS = 180; // stability debounce for unambiguous quiet-room commands
const RECENT_SPEECH_MS = 1800; // echo-tail recovery window after TTS finishes
const MAX_SOFT_ERRORS = 3; // consecutive unknown errors before auto-restart gives up

const normSpeech = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const BARGE_TAIL_RE = /(?:^|\s)(stop reading|stop talking|stop speaking|stop it|stop|pause reading|pause|mute|unmute|next step|previous step|go back|repeat|exit cooking|back to overview|exit)$/;
const FAST_EXACT_RE = /^(?:next step|previous step|go back|start cooking|repeat|stop reading|exit cooking|back to overview|undo)$/;
const COMPOUND_STOP_RE = /^(?:stop|pause)\s+(.+)$/;

/**
 * Pure: detect an unambiguous voice command from a live interim transcript.
 * - While TTS is speaking (barge-in): matches even at the tail of speaker-echo text
 *   (none of the 56 recipe steps contain these words), so saying "stop" cuts audio in ~0.2 s.
 * - While silent: matches only complete non-prefix commands (fired after a short debounce).
 */
export function extractBargeIn(interim, ctx = {}) {
  const norm = normSpeech(interim);
  if (!norm) return null;
  if (ctx?.ttsStatus === 'speaking') {
    const m = BARGE_TAIL_RE.exec(norm);
    return m ? m[1] : null;
  }
  return FAST_EXACT_RE.test(norm) ? norm : null;
}

/**
 * Pure: parse a final transcript, recovering rapid "stop next step" mashups or
 * speaker-echo prefixes when TTS is speaking (or just finished within RECENT_SPEECH_MS).
 */
export function recoverSpokenCommand(text, ctx = {}, { recentlySpoke = false } = {}) {
  const action = parseCommand(text, ctx);
  if (action.type !== 'UNRECOGNISED') return { action, text };
  const norm = normSpeech(text);
  const comp = COMPOUND_STOP_RE.exec(norm);
  if (comp) {
    const next = parseCommand(comp[1], ctx);
    if (next.type !== 'UNRECOGNISED') return { action: next, text: comp[1] };
  }
  if (ctx?.ttsStatus === 'speaking' || recentlySpoke) {
    const tail = extractBargeIn(norm, { ...ctx, ttsStatus: 'speaking' });
    if (tail) {
      const recovered = parseCommand(tail, ctx);
      if (recovered.type !== 'UNRECOGNISED') return { action: recovered, text: tail };
    }
  }
  return { action, text };
}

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
 *          getContext?:()=>object, lang?:string, RecCtor?:Function|null}} cb
 */
export function createVoiceEngine({ onInterim, onFinal, onCommand, onStatus, getContext, lang = 'en-US', RecCtor } = {}) {
  const Ctor = RecCtor !== undefined
    ? RecCtor
    : (typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null);
  const isSupported = Boolean(Ctor);
  let status = isSupported ? 'idle' : 'unsupported';
  let message = isSupported ? '' : 'Voice recognition is not supported in this browser — use Chrome or the simulated voice bar';
  let enabled = false;
  let running = false;
  let restartTimer = null;
  let interimTimer = null;
  let fastRestart = false;
  let bargeInUntil = 0;
  let lastSpokeAt = 0;
  let softErrors = 0;
  let rec = null;

  const setStatus = (s, msg = '') => {
    status = s;
    message = msg;
    try { onStatus?.(s, msg); } catch (e) { console.error(e); }
  };

  function noteSpeaking() { lastSpokeAt = Date.now(); }

  /** Same path for real recognition and the simulated voice bar. */
  function submit(transcript) {
    const raw = String(transcript ?? '').trim();
    if (!raw) return null;
    clearTimeout(interimTimer);
    let ctx = {};
    try { ctx = getContext?.() ?? {}; } catch (e) { console.error(e); }
    if (ctx.ttsStatus === 'speaking') lastSpokeAt = Date.now();
    const recentlySpoke = (Date.now() - lastSpokeAt) < RECENT_SPEECH_MS;
    const { action, text } = recoverSpokenCommand(raw, ctx, { recentlySpoke });
    try { onFinal?.(text); } catch (e) { console.error(e); }
    if (action.type === 'TIMER_ADD' && !Number.isFinite(action.now)) action.now = Date.now();
    try { onCommand?.(action); } catch (e) { console.error(e); }
    return action;
  }

  function flushWithFastCommand(cmd) {
    clearTimeout(interimTimer);
    bargeInUntil = Date.now() + 350;
    fastRestart = true;
    submit(cmd);
    if (rec && running) {
      try { rec.abort ? rec.abort() : rec.stop(); } catch { /* already stopping */ }
    }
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
      if (status !== 'listening') setStatus('listening');
    };
    r.onresult = (ev) => {
      if (Date.now() < bargeInUntil) return;
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          clearTimeout(interimTimer);
          submit(text);
        } else {
          interim += text;
        }
      }
      const cleanInterim = interim.trim();
      if (!cleanInterim) return;
      try { onInterim?.(cleanInterim); } catch (e) { console.error(e); }
      let ctx = {};
      try { ctx = getContext?.() ?? {}; } catch (e) { console.error(e); }
      if (ctx.ttsStatus === 'speaking') {
        lastSpokeAt = Date.now();
        const hit = extractBargeIn(cleanInterim, ctx);
        if (hit) { flushWithFastCommand(hit); return; }
      } else {
        const fast = extractBargeIn(cleanInterim, ctx);
        clearTimeout(interimTimer);
        if (fast) {
          interimTimer = setTimeout(() => {
            if (enabled && running && Date.now() >= bargeInUntil) flushWithFastCommand(fast);
          }, INTERIM_STABLE_MS);
        }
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
      clearTimeout(interimTimer);
      if (enabled) {
        const delay = fastRestart ? BARGE_RESTART_MS : RESTART_DELAY_MS;
        fastRestart = false;
        clearTimeout(restartTimer);
        restartTimer = setTimeout(() => { if (enabled) safeStart(); }, delay);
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
    fastRestart = false;
    clearTimeout(restartTimer);
    clearTimeout(interimTimer);
    if (rec && running) {
      try { rec.stop(); } catch { /* not running */ }
    }
    if (isSupported) setStatus('idle');
  }

  return {
    start,
    stop,
    submit,
    noteSpeaking,
    isSupported,
    get status() { return status; },
    get message() { return message; },
    get enabled() { return enabled; },
  };
}

// ------------------------------------------------------------------ text to speech
//
// V10/V11: createTTS() speaks through four tiers.
//   0.   Pre-synthesized static neural voice pack (assets/tts/manifest.json + *.mp3):
//        instant zero-latency playback locally and on GitHub Pages with native audio.playbackRate.
//   1-2. tools/demo_server.py: POST /api/tts -> MP3 (dynamic utterances such as live timer
//        countdowns; Doubao-Seed-TTS-3.0 when configured, otherwise edge-tts neural voices).
//        Detected without any 404: the page's own HEAD response must carry X-Kitchen-TTS.
//   3.   the browser's SpeechSynthesis with the most natural installed voice (rankVoice / pickVoice).
// Any higher-tier failure falls back seamlessly to the next tier for that utterance.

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

export const TTS_BACKENDS = Object.freeze(['pack', 'doubao', 'edge', 'browser', 'idle']);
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
 *          probeUrl?:string|null, manifestUrl?:string|null, apiBase?:string}} opts
 * The last seven are test seams; they default to the browser globals (probeUrl = this page).
 */
export function createTTS({ onStatus, lang = 'en-US', fetchImpl, AudioCtor, synth: synthOpt, Utter: UtterOpt, probeUrl, manifestUrl, apiBase = '' } = {}) {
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
  let current = null; // { gen, mode: 'pack'|'remote'|'browser', audio, abort, paused, fail }
  const pack = { available: false, clips: null, hasYue: false, voices: { en: null, yue: null } };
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

  // ---- tier 0 (pre-synthesized static voice pack) + tiers 1-2 (demo server) probe
  let packPending = false;
  async function probePack() {
    let url = manifestUrl;
    if (url === undefined) {
      const loc = win?.location;
      url = loc && /^https?:$/.test(loc.protocol) ? 'assets/tts/manifest.json' : null;
    }
    if (!fetchFn || !AudioC || !url) return false;
    packPending = true;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), PROBE_TIMEOUT_MS);
    try {
      const res = await fetchFn(url, { cache: 'no-cache', signal: ctrl?.signal });
      if (!res?.ok) return false;
      const data = await res.json();
      if (data?.clips && typeof data.clips === 'object' && Object.keys(data.clips).length > 0) {
        pack.available = true;
        pack.clips = data.clips;
        pack.hasYue = Object.keys(data.clips).some((k) => k.startsWith('yue|'));
        pack.voices = { en: data.voices?.en ?? null, yue: data.voices?.yue ?? null };
      }
    } catch { /* no static voice pack: fall through to demo server / SpeechSynthesis */ }
    finally { packPending = false; clearTimeout(timer); }
    return pack.available;
  }

  async function probeRemote() {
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
    } catch { /* no demo server (GitHub Pages, http.server, timeout): stay on pack / SpeechSynthesis */ }
    finally { clearTimeout(timer); }
    return remote.available;
  }

  const packReady = probePack();
  const ready = Promise.all([packReady, probeRemote()]).then(([packOk, remoteOk]) => {
    if (backend === 'idle') {
      backend = packOk ? 'pack' : (remoteOk ? remote.provider : (synthOk ? 'browser' : 'idle'));
    }
    return packOk || remoteOk;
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

  // ---- tier 0: pre-synthesized static voice pack (zero synthesis wait, native playbackRate)
  function speakPack(text, zh, gen, clipUrl) {
    const r = Math.min(2, Math.max(0.5, rate));
    const audio = new AudioC(clipUrl);
    try {
      audio.playbackRate = r;
      if ('preservesPitch' in audio) audio.preservesPitch = true;
    } catch { /* mock Audio */ }
    const c = { gen, mode: 'pack', audio, abort: null, paused: false, fail: () => {} };
    current = c;
    let failed = false;
    c.fail = () => {
      if (failed || gen !== generation) return;
      failed = true;
      current = null;
      if (remote.available && text.length <= REMOTE_MAX_TEXT) {
        speakRemote(text, zh, gen);
      } else {
        speakBrowser(text, zh, gen);
      }
    };
    audio.onplaying = () => { if (gen === generation) { backend = 'pack'; report('speaking'); } };
    audio.onended = () => { if (gen === generation) { current = null; report('idle'); } };
    audio.onerror = () => c.fail();
    if (!c.paused) play(c);
  }

  function cancel() {
    generation += 1;
    stopCurrent();
    report(muted ? 'muted' : 'idle');
  }

  /** Can Chinese be spoken? (static pack / demo server: always; browser: a zh voice is installed) */
  function hasChinese() {
    if (pack.hasYue || packPending || remote.available) return true;
    if (!synthOk) return false;
    if (!zhVoice) pickVoices();
    return Boolean(zhVoice);
  }

  function dispatchSpeech(clean, zh, gen) {
    const l = zh ? 'yue' : 'en';
    const clipUrl = pack.clips?.[`${l}|${clean}`];
    if (clipUrl && AudioC) { speakPack(clean, zh, gen, clipUrl); report('speaking'); return true; }
    if (remote.available && clean.length <= REMOTE_MAX_TEXT) { speakRemote(clean, zh, gen); report('speaking'); return true; }
    return speakBrowser(clean, zh, gen);
  }

  /** speak(text) in English; speak(text, {zh:true}) in Cantonese / Chinese (caller checks hasChinese()). */
  function speak(text, { zh = false } = {}) {
    if (!synthOk && !pack.available && !packPending && !remote.available) return false;
    generation += 1;
    const gen = generation;
    stopCurrent(); // never queue on top of an old step
    if (muted) { report('muted'); return false; }
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) { report('idle'); return false; }
    if (packPending && AudioC) {
      report('speaking');
      packReady.then(() => { if (gen === generation && !muted) dispatchSpeech(clean, zh, gen); });
      return true;
    }
    return dispatchSpeech(clean, zh, gen);
  }

  function pause() {
    if (muted) return;
    const c = current;
    if (c?.mode === 'pack' || c?.mode === 'remote') {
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
    if (c?.mode === 'pack' || c?.mode === 'remote') {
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
    if (Number.isFinite(n) && n > 0.3 && n < 3) {
      rate = n;
      if (current?.mode === 'pack' && current.audio) {
        try { current.audio.playbackRate = Math.min(2, Math.max(0.5, rate)); } catch { /* ignore */ }
      }
    }
  }

  function setMuted(b) {
    muted = Boolean(b);
    if (muted) { generation += 1; stopCurrent(); report('muted'); }
    else report('idle');
  }

  return {
    speak, cancel, pause, resume, setRate, setMuted, hasChinese,
    /** Promise<boolean>: resolves once the static-pack and demo-server probes finish. */
    ready,
    get isSupported() { return synthOk || pack.available || remote.available; },
    get status() { return status; },
    get rate() { return rate; },
    /** 'pack' | 'doubao' | 'edge' | 'browser' | 'idle' (probe pending / nothing available) */
    get backend() { return backend; },
    get voiceName() { return pack.voices.en || (remote.available ? remote.voices.en : (voice?.name ?? null)); },
    get zhVoiceName() { return pack.voices.yue || (remote.available ? remote.voices.yue : (zhVoice?.name ?? null)); },
  };
}
