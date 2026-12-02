"""Verify the #V5-1 documents against the V4 code (run on Windows from the repo root).
python tools/verify_docs.py  -> prints a summary; exit 1 on any failure."""
import os, re, sys, glob
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COURSE = os.path.dirname(ROOT)
os.chdir(ROOT)
DOCS = ['docs/Final_Report_Master_Draft.md', 'docs/Video_Demo_Script_5min.md', 'docs/Gap_Checklist_Audit.md']
SRT = 'docs/Video_Demo_Captions.srt'
fails = []
def fail(msg): fails.append(msg); print('FAIL', msg)
text = {d: open(d, encoding='utf-8').read() for d in DOCS if os.path.exists(d)}
for d in DOCS:
    if d not in text: fail(f'missing {d}')
# ---- appendix tokens
tokens = {}
for line in text.get(DOCS[0], '').split('\n'):
    m = re.match(r'^\| `([^`]+):(\d+)` \| `(.+?)` \|', line)
    if m: tokens[(m[1], int(m[2]))] = m[3].replace('\\|', '|')
# ---- citations
cite_re = re.compile(r'((?:js|css|tests)/[\w./-]+\.(?:js|css|mjs)|index\.html):(\d+)')
cites = {}
for d, s in text.items():
    for m in cite_re.finditer(s): cites.setdefault((m[1], int(m[2])), set()).add(d)
cache = {}
ok_tok = 0
for (f, n), where in sorted(cites.items()):
    if f not in cache:
        cache[f] = open(f, encoding='utf-8').read().split('\n') if os.path.exists(f) else None
    L = cache[f]
    if L is None: fail(f'{f}:{n} file missing ({", ".join(sorted(where))})'); continue
    if n < 1 or n > len(L) or not L[n-1].strip(): fail(f'{f}:{n} line missing/empty'); continue
    tok = tokens.get((f, n))
    if tok is None: fail(f'{f}:{n} cited in {sorted(where)} but has no Appendix A token'); continue
    if tok not in L[n-1]: fail(f'{f}:{n} does not contain {tok!r}: {L[n-1].strip()[:100]!r}'); continue
    ok_tok += 1
for k in tokens:
    if k not in cites: fail(f'appendix row {k} never cited')  # cannot happen: rows are citations themselves
# external wireframe citation
wf = os.path.join(COURSE, '05_Project_Design_Report', 'figures', 'draw_wireframes_v2.py')
wl = open(wf, encoding='utf-8').read().split('\n')[174]
ext_ok = 'ha="center"' in wl and 'Add the rice' in wl
if not ext_ok: fail('draw_wireframes_v2.py:175 not centred step text')
# ---- screenshots
shots = set()
for d, s in text.items():
    for m in re.finditer(r'screenshots/v4/[\w.-]+\.png', s): shots.add(m[0])
missing = [p for p in shots if not os.path.exists(p)]
for p in missing: fail(f'missing screenshot {p}')
# ---- \rightarrow
all_txt = dict(text)
if os.path.exists(SRT): all_txt[SRT] = open(SRT, encoding='utf-8').read()
rarrow = sum(s.count('\\rightarrow') for s in all_txt.values())
if rarrow: fail(f'{rarrow} \\rightarrow found')
# ---- SRT
def ts(x):
    h, m, rest = x.split(':'); s, ms = rest.split(',')
    return int(h)*3600000 + int(m)*60000 + int(s)*1000 + int(ms)
srt_n = 0; last_end = 0; max_cps = 0; max_len = 0; max_lines = 0
if not os.path.exists(SRT): fail('missing SRT')
else:
    raw = open(SRT, 'rb').read()
    try: body = raw.decode('utf-8')
    except UnicodeDecodeError: fail('SRT not UTF-8'); body = ''
    blocks = [b for b in re.split(r'\r?\n\r?\n', body.strip()) if b.strip()]
    prev_end = -1
    for i, b in enumerate(blocks, 1):
        ls = b.splitlines()
        if ls[0].strip() != str(i): fail(f'SRT cue {i}: index {ls[0]!r}')
        m = re.fullmatch(r'(\d\d:\d\d:\d\d,\d\d\d) --> (\d\d:\d\d:\d\d,\d\d\d)', ls[1].strip()) if len(ls) > 1 else None
        if not m: fail(f'SRT cue {i}: bad timing line'); continue
        a, e = ts(m[1]), ts(m[2])
        if e <= a: fail(f'SRT cue {i}: end <= start')
        if a < prev_end: fail(f'SRT cue {i}: overlaps previous')
        prev_end = e
        tl = ls[2:]
        if not tl or len(tl) > 2: fail(f'SRT cue {i}: {len(tl)} text lines')
        max_lines = max(max_lines, len(tl)); max_len = max(max_len, *(len(x) for x in tl)) if tl else max_len
        cps = sum(len(x) for x in tl) / ((e - a) / 1000)
        max_cps = max(max_cps, cps)
    srt_n = len(blocks); last_end = prev_end
    if last_end > ts('00:04:45,000'): fail(f'SRT last end {last_end} ms > 4:45')
    if max_cps > 20: fail(f'SRT reading speed {max_cps:.1f} cps > 20')
# ---- script timestamps
sc = text.get(DOCS[1], '')
rows = re.findall(r'^\| (\d):(\d\d)–(\d):(\d\d) \|', sc, flags=re.M)
prev = -1; script_end = 0
for r in rows:
    a = int(r[0])*60 + int(r[1]); e = int(r[2])*60 + int(r[3])
    if e <= a or a < prev: fail(f'script row {r} not monotonic')
    prev = e; script_end = e
if script_end > 285: fail(f'script ends at {script_end}s > 4:45')
print('---- SUMMARY')
print(f'citations: {len(cites)} unique path:line, {ok_tok} verified with token; appendix rows {len(tokens)}')
print(f'external wireframe citation (draw_wireframes_v2.py:175 centred): {ext_ok}')
print(f'screenshots referenced: {len(shots)}, missing {len(missing)}')
print(f'\\rightarrow occurrences: {rarrow}')
print(f'SRT: {srt_n} cues, last end {last_end/1000:.3f}s, max {max_lines} lines/cue, max {max_len} chars/line, max {max_cps:.1f} chars/s')
print(f'script: {len(rows)} timed rows, ends at {script_end//60}:{script_end%60:02d}')
print('RESULT', 'FAIL' if fails else 'PASS', f'({len(fails)} failures)')
sys.exit(1 if fails else 0)
