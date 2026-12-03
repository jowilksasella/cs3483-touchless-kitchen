#!/usr/bin/env python3
"""Pre-synthesize static neural TTS clips for Touchless Kitchen into assets/tts/.

Extracts the canonical English + Cantonese spoken strings directly by driving
js/state.js + js/recipes.js + js/i18n.js in Node.js (guaranteeing byte-for-byte
key parity with runtime tts.speak calls), then generates MP3 clips with edge-tts
and writes assets/tts/manifest.json for instant zero-latency playback both locally
and on GitHub Pages (0 API keys, 0 Doubao quota spent).

Usage:
    python tools/build_tts_pack.py
    python tools/build_tts_pack.py --en-voice en-US-EmmaMultilingualNeural --yue-voice zh-HK-HiuGaaiNeural
"""
import argparse
import asyncio
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time

try:
    import edge_tts  # type: ignore
except ImportError as exc:
    print(f'[ERROR] edge-tts is required (pip install edge-tts): {exc}', file=sys.stderr)
    sys.exit(1)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'tts')

DEFAULT_EN_VOICE = 'en-US-EmmaMultilingualNeural'
DEFAULT_YUE_VOICE = 'zh-HK-HiuGaaiNeural'

NODE_EXTRACTOR = r"""
import { RECIPES } from './js/recipes.js';
import { initialState, reduce } from './js/state.js';
import { speechZh } from './js/i18n.js';

const enSet = new Set();
const yueSet = new Set();

function norm(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

function recordFromState(state, recipe) {
  for (const fx of state.effects || []) {
    if (fx.kind !== 'speak') continue;
    const en = norm(fx.text);
    if (en) enSet.add(en);
    const zh = norm(speechZh(fx.text, recipe));
    if (zh) yueSet.add(zh);
  }
}

function recordDirect(enText, recipe = null) {
  const en = norm(enText);
  if (en) enSet.add(en);
  const zh = norm(speechZh(enText, recipe));
  if (zh) yueSet.add(zh);
}

// 1. Walk every recipe through Overview, Full Ingredients, every Step, Step Ingredients,
//    Step Timers finishing, and Completion (both initial & repeat).
for (const recipe of RECIPES) {
  let s = initialState();
  s = reduce(s, { type: 'OPEN_RECIPE', id: recipe.id, source: 'touch' });

  // Overview spoken summary & full ingredients read-out
  let ovPlay = reduce(s, { type: 'TTS_PLAY', source: 'voice' });
  recordFromState(ovPlay, recipe);
  let ovIng = reduce(s, { type: 'READ_INGREDIENTS', source: 'voice' });
  recordFromState(ovIng, recipe);

  // Start cooking (Step 1)
  s = reduce(s, { type: 'START_COOKING', source: 'touch' });
  recordFromState(s, recipe);

  for (let i = 0; i < recipe.steps.length; i++) {
    if (i > 0) {
      s = reduce(s, { type: 'NEXT_STEP', source: 'touch' });
      recordFromState(s, recipe);
    }
    // Step ingredients read-out (covers both real list and "No new ingredients...")
    const ingSt = reduce(s, { type: 'READ_INGREDIENTS', source: 'voice' });
    recordFromState(ingSt, recipe);

    // Built-in step timer finish announcement (if step has a timer)
    const stepObj = recipe.steps[i];
    if (stepObj && (stepObj.timerSec || stepObj.timer)) {
      const label = stepObj.timerLabel || stepObj.timer?.label || `Step ${i + 1}`;
      recordDirect(`Timer finished for ${label}`, recipe);
      recordDirect(`${label} is finished.`, recipe);
    }
  }

  // Advance past last step -> Recipe complete (+ Exit hint)
  const doneSt = reduce(s, { type: 'NEXT_STEP', source: 'touch' });
  recordFromState(doneSt, recipe);
  // Repeat on completion screen -> short Recipe complete
  const doneRep = reduce(doneSt, { type: 'TTS_REPEAT', source: 'voice' });
  recordFromState(doneRep, recipe);
}

// 2. Common static & recovery prompts across screens
let base = initialState();
recordFromState(reduce(base, { type: 'TIMER_CHECK', source: 'voice' }), null);

// Ambiguous "open egg" disambiguation bar (RECIPES order: fried-rice then tomato-egg, plus reverse)
for (const ids of [['fried-rice', 'tomato-egg'], ['tomato-egg', 'fried-rice']]) {
  const ambig = reduce(base, { type: 'AMBIGUOUS_OPEN', query: 'egg', ids, source: 'voice' });
  recordFromState(ambig, null);
}

// Undo back to step 1..10 & common undo labels
for (let stepNum = 1; stepNum <= 10; stepNum++) {
  recordDirect(`Undone. Back to step ${stepNum}.`, null);
}
for (const lbl of ['Next step', 'Previous step', 'Exit to overview', 'Back to recipes', 'Cancel all timers', 'Cancel timer', 'Filter recipes', 'Search recipes']) {
  recordDirect(`Undone: ${lbl}.`, null);
}
for (const cnt of [2, 3, 4]) {
  recordDirect(`Cancel all ${cnt} active timers? Say "Confirm" or "No".`, null);
}
recordDirect('Timer finished for Timer', null);
recordDirect('Timer is finished.', null);

console.log(JSON.stringify({
  en: Array.from(enSet).sort(),
  yue: Array.from(yueSet).sort(),
}, null, 2));
"""


def is_valid_mp3(data: bytes) -> bool:
    if len(data) < 512:
        return False
    return data[:3] == b'ID3' or (data[0] == 0xFF and (data[1] & 0xE0) == 0xE0)


def extract_corpus():
    res = subprocess.run(
        ['node', '--input-type=module', '-e', NODE_EXTRACTOR],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding='utf-8',
        check=True,
    )
    return json.loads(res.stdout)


def clip_filename(lang: str, voice: str, text: str) -> str:
    digest = hashlib.sha256(f'{lang}|{voice}|{text}'.encode('utf-8')).hexdigest()[:16]
    return f'{digest}.mp3'


def write_atomic(path: str, data: bytes) -> None:
    folder = os.path.dirname(path)
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, suffix='.part')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
        os.replace(tmp, path)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


async def synth_one(sem: asyncio.Semaphore, lang: str, voice: str, text: str, out_path: str, retries: int = 5):
    if os.path.exists(out_path):
        try:
            with open(out_path, 'rb') as f:
                existing = f.read()
            if is_valid_mp3(existing):
                return 'cached', len(existing)
        except OSError:
            pass

    last_err = None
    for attempt in range(1, retries + 1):
        async with sem:
            try:
                buf = bytearray()
                comm = edge_tts.Communicate(text, voice)
                async for chunk in comm.stream():
                    if chunk.get('type') == 'audio':
                        buf += chunk['data']
                data = bytes(buf)
                if not is_valid_mp3(data):
                    raise RuntimeError(f'invalid MP3 payload ({len(data)} bytes)')
                write_atomic(out_path, data)
                return 'generated', len(data)
            except Exception as exc:
                last_err = exc
        await asyncio.sleep(min(6.0, 0.8 * (2 ** (attempt - 1))))
    raise RuntimeError(f'Failed after {retries} attempts ({lang}/{voice}): {last_err} | text={text[:50]!r}')


async def build_pack(en_voice: str, yue_voice: str, concurrency: int):
    t0 = time.monotonic()
    corpus = extract_corpus()
    os.makedirs(os.path.join(OUT_DIR, 'en'), exist_ok=True)
    os.makedirs(os.path.join(OUT_DIR, 'yue'), exist_ok=True)

    tasks = []
    manifest_clips = {}
    expected_files = set()

    for lang, voice in (('en', en_voice), ('yue', yue_voice)):
        for text in corpus[lang]:
            fname = clip_filename(lang, voice, text)
            rel_url = f'assets/tts/{lang}/{fname}'
            abs_path = os.path.join(OUT_DIR, lang, fname)
            manifest_clips[f'{lang}|{text}'] = rel_url
            expected_files.add(os.path.normpath(abs_path))
            tasks.append((lang, voice, text, abs_path))

    print(f'Corpus extracted: {len(corpus["en"])} EN + {len(corpus["yue"])} YUE = {len(tasks)} total clips', flush=True)
    sem = asyncio.Semaphore(concurrency)
    done = 0
    gen_count = 0
    cache_count = 0
    total_bytes = 0
    failed = []

    async def runner(item):
        nonlocal done, gen_count, cache_count, total_bytes
        lang, voice, text, abs_path = item
        try:
            kind, sz = await synth_one(sem, lang, voice, text, abs_path)
            done += 1
            total_bytes += sz
            if kind == 'generated':
                gen_count += 1
            else:
                cache_count += 1
            if done % 25 == 0 or done == len(tasks):
                print(f'  progress {done}/{len(tasks)} (generated={gen_count}, cached={cache_count}, {total_bytes/1024/1024:.2f} MB)', flush=True)
        except Exception as exc:
            failed.append(str(exc))
            print(f'  [ERR] {exc}', file=sys.stderr, flush=True)

    await asyncio.gather(*(runner(item) for item in tasks))

    if failed:
        print(f'[FAIL] {len(failed)} clips failed to synthesize.', file=sys.stderr)
        return 1

    # Prune stale MP3 files from older voices if any
    pruned = 0
    for lang in ('en', 'yue'):
        folder = os.path.join(OUT_DIR, lang)
        for name in os.listdir(folder):
            if not name.endswith('.mp3'):
                continue
            p = os.path.normpath(os.path.join(folder, name))
            if p not in expected_files:
                os.remove(p)
                pruned += 1

    manifest = {
        'version': 1,
        'provider': 'edge',
        'voices': {
            'en': en_voice,
            'yue': yue_voice,
        },
        'count': len(manifest_clips),
        'clips': dict(sorted(manifest_clips.items())),
    }
    manifest_path = os.path.join(OUT_DIR, 'manifest.json')
    write_atomic(manifest_path, (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))

    dt = time.monotonic() - t0
    print(f'[OK] Built assets/tts/manifest.json: {len(manifest_clips)} clips, {total_bytes/1024/1024:.2f} MB, pruned={pruned}, elapsed={dt:.1f}s', flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser(description='Pre-synthesize Touchless Kitchen static TTS pack')
    ap.add_argument('--en-voice', default=DEFAULT_EN_VOICE)
    ap.add_argument('--yue-voice', default=DEFAULT_YUE_VOICE)
    ap.add_argument('--concurrency', type=int, default=4)
    args = ap.parse_args()
    return asyncio.run(build_pack(args.en_voice, args.yue_voice, max(1, min(8, args.concurrency))))


if __name__ == '__main__':
    sys.exit(main())
