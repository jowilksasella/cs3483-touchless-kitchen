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

/** @param {{onStatus?:(status:'speaking'|'paused'|'idle'|'muted')=>void, lang?:string}} opts */
export function createTTS({ onStatus, lang = 'en-US' } = {}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  const Utter = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null;
  const isSupported = Boolean(synth && Utter);
  let rate = 1.0;
  let muted = false;
  let status = 'idle';
  let voice = null;
  let zhVoice = null; // zh-HK > zh-TW > zh-CN (null = none installed → caller falls back to English)
  let generation = 0; // invalidates callbacks of cancelled utterances

  const report = (s) => {
    if (s === status) return;
    status = s;
    try { onStatus?.(s); } catch (e) { console.error(e); }
  };

  function pickVoice() {
    if (!isSupported) return;
    const voices = synth.getVoices() || [];
    const norm = (v) => String(v.lang || '').replace('_', '-').toLowerCase();
    voice = voices.find((v) => norm(v) === lang.toLowerCase() && v.localService)
      || voices.find((v) => norm(v) === 'en-us')
      || voices.find((v) => norm(v) === 'en-gb')
      || voices.find((v) => norm(v).startsWith('en'))
      || null;
    zhVoice = ['zh-hk', 'zh-tw', 'zh-cn'].map((l) => voices.find((v) => norm(v) === l)).find(Boolean)
      || voices.find((v) => /^yue|^zh-hant/.test(norm(v)))
      || null;
  }
  if (isSupported) {
    pickVoice();
    try { synth.addEventListener?.('voiceschanged', pickVoice); } catch { /* old browsers */ }
  }

  function cancel() {
    generation += 1;
    if (isSupported) synth.cancel();
    report(muted ? 'muted' : 'idle');
  }

  /** Is a Chinese voice installed? (voices may load late: re-checks once) */
  function hasChinese() {
    if (!isSupported) return false;
    if (!zhVoice) pickVoice();
    return Boolean(zhVoice);
  }

  /** speak(text) in English; speak(text, {zh:true}) with the Chinese voice (caller checks hasChinese()). */
  function speak(text, { zh = false } = {}) {
    if (!isSupported) return false;
    generation += 1;
    const gen = generation;
    synth.cancel(); // never queue on top of an old step
    if (muted) { report('muted'); return false; }
    const chunks = splitForSpeech(text);
    if (!chunks.length) { report('idle'); return false; }
    if (!voice || (zh && !zhVoice)) pickVoice();
    const v = zh && zhVoice ? zhVoice : voice;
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

  function pause() {
    if (!isSupported || muted) return;
    if (synth.speaking) { synth.pause(); report('paused'); }
  }

  function resume() {
    if (!isSupported || muted) return;
    if (synth.paused || status === 'paused') { synth.resume(); report('speaking'); }
  }

  function setRate(r) {
    const n = Number(r);
    if (Number.isFinite(n) && n > 0.3 && n < 3) rate = n;
  }

  function setMuted(b) {
    muted = Boolean(b);
    if (muted) { generation += 1; if (isSupported) synth.cancel(); report('muted'); }
    else report('idle');
  }

  return {
    speak, cancel, pause, resume, setRate, setMuted, isSupported, hasChinese,
    get status() { return status; },
    get rate() { return rate; },
    get voiceName() { return voice?.name ?? null; },
    get zhVoiceName() { return zhVoice?.name ?? null; },
  };
}
