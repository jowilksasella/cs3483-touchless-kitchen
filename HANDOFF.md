# CS3483 Prototype — Agent Handoff State
- **Updated At (HKT)**: 2026-11-29 18:25
- **GitHub Private Repo**: https://github.com/jowilksasella/cs3483-touchless-kitchen
- **Current Branch / Latest Commit**: `main` / `dead7fa` (last content commit; the commit updating this HANDOFF.md comes directly after it — run `git log -n 1` for the exact head)
- **Latest GitHub Release**: `V0` (V1 is tagged by the main agent only after #3 closes V1)
- **Master Plan Reference**: `C:\Users\Administrator\.gemini\antigravity\brain\5021f3cb-0fd3-4d12-bbeb-0324c67d3fd4\CS3483_Opus_Execution_Plan.md`

## 1. Sub-Agent Queue Progress
- [x] #1 (V0): `js/recipes.js` (8 recipes + search), `js/state.js` (pure reducer/store/derive), `tests/state.test.mjs` (15 passing), `Start_Demo.bat`, `README_HOW_TO_RUN.txt`, placeholder `index.html`, this file
- [x] #2 (V1前半): `js/audio_feedback.js`, `js/voice_parser.js`, `js/voice_engine.js`, `js/gesture_core.js`, `js/gesture_engine.js`, `vendor/` (p5 1.11.13, ml5 1.4.0), `tests/voice.test.mjs`, `tests/gesture.test.mjs` (38 tests total passing)
- [x] #3 (V1收口): `app.html`, `css/base.css`, `css/variant-1-v3.css`, `js/pointer.js`, `js/ui_helpers.js`, `js/views/variant1_view.js`, `js/views/placeholder_view.js`, `js/app.js`, `js/demo_controls.js`, launcher `index.html` (interim), `tools/heartbeat.sh` + `tools/watchdog/`, `screenshots/v1/*.png`
- [ ] #4 (V2): Variants 2 & 3, switcher, index.html, Teammate_Vote_Message.txt
- [ ] #5 (V2.1): Report_Section4_5_Upgrade.md + video script

## 2. Files Created / Modified & Entry Points
| File | Role |
|---|---|
| `js/recipes.js` | `RECIPES` (8 dishes, order = wireframe A1), `getRecipe(id)`, `searchRecipes(query, list?)`, `normaliseText(s)`. Each recipe: `id, name, minutes, servings, difficulty, tags, ingredients[{name,qty}], steps[{text, ingredients[], timerSec}], svg` (inline, viewBox 0 0 120 90, greys + accent `#D9480F`). |
| `js/state.js` | Pure ES module (imports only `recipes.js`). Exports `SCREENS, FONT_LEVELS, FILTERS, TTS_RATES, TTS_STATUSES, initialState, reduce, createStore, derive, formatDuration`. |
| `tests/state.test.mjs` | `node:test` suite. Run: `node --test` (auto-discovers) or `node --test tests/*.test.mjs`. |
| `Start_Demo.bat` | CRLF. cd to script dir → `python`/`py -m http.server 8765` in window "CS3483 Demo Server" → wait 1.5 s → Chrome (3 install paths, then `start chrome`, then default browser) at `http://localhost:8765/index.html`. |
| `README_HOW_TO_RUN.txt` | 3-step guide, Traditional Chinese + English. |
| `index.html` | V0 placeholder; imports `js/state.js` as a browser smoke test. **Replace in V2.** |
| `js/audio_feedback.js` | Web Audio synthesised cues (260–660 Hz). Exports `FREQ_MIN, FREQ_MAX, SOUND_SPECS, createAudioFeedback`. Instance: `unlock(), play(name), setMuted(b), muted, unlocked`. Sounds: `confirm, error, nav, timerDone, listen`. Call `unlock()` inside the first pointer/key handler. |
| `js/voice_parser.js` | Pure, Node-testable. Exports `COMMANDS_BY_SCREEN, normaliseTranscript, parseDuration, matchRecipe, parseCommand`. `parseCommand(transcript, {screen, …})` → a `state.js` action with `source:'voice'`, or `{type:'UNRECOGNISED', transcript, hint}`. `COMMANDS_BY_SCREEN` = on-screen cheat-sheet labels. |
| `js/voice_engine.js` | Web Speech adapter (en-US). Exports `VOICE_STATUSES, createVoiceEngine, splitForSpeech, createTTS`. `createVoiceEngine({onInterim,onFinal,onCommand,onStatus,getContext})` → `start(), stop(), submit(text), isSupported, status, message, enabled` (`submit` = typed/simulated transcript through the same parser). `createTTS({onStatus})` → `speak, cancel, pause, resume, setRate, setMuted, isSupported, status, rate, voiceName` (chunked utterances via `splitForSpeech`). Statuses: `unsupported, idle, listening, error, denied`. |
| `js/gesture_core.js` | Pure, Node-testable. Exports `KP, DEFAULT_GESTURE_OPTS, dist, constrain, palmSize, curlRatio, pinchRatio, fingerExtended, pinchPosture, createGestureCore, createDwellTracker`. EMA cursor + C-D sub-rectangle, grab/release, swipe, pinch; dwell tracker. |
| `js/gesture_engine.js` | Browser adapter (p5 instance mode PiP + ml5 handPose). Exports `GESTURE_STATUSES, loadGestureLibraries, createGestureEngine`. `await createGestureEngine({container,onEvent,onStatus,opts})` → `start()` (Promise of final status; idempotent), `stop()`, `simulate(event)`, `setDebug(b)`, `status, message, libraries, metrics`. Statuses: `loading, ready, tracking, no-camera, denied, model-error, stopped`. Never throws. |
| `vendor/` | `p5.min.js` 1.11.13, `ml5.min.js` 1.4.0, `VERSIONS.txt` (source URLs + sha256). |
| `tests/voice.test.mjs`, `tests/gesture.test.mjs` | Parser/duration/audio-band tests; synthetic-keypoint gesture tests. |
| `app.html` | Single route `app.html?variant=1|2|3` (`&camera=0` disables the webcam, `&voice=0` voice). Tablet frame, `#view-root`, status chips (camera / mic / heard / TTS / dev keys), `#edge` overlay, `#toast` feedback badge, side legend + PiP `#pip`, floating `#switcher`, `#cursor` (dwell ring), `#caption`, `#dev-console`. |
| `css/base.css` | Palette tokens, frame, chips, cursor/dwell ring, edge feedback (`edge--ok` 4px orange inner frame + glow; `edge--info` dark frame + dotted inner line; `edge--error` distinct pattern; `edge--timer` 8px), toast kinds (error = white + 3px dashed border + icon), disabled-not-hidden buttons (dashed), switcher, dev console, `body.clean` rules. |
| `css/variant-1-v3.css` | Variant 1 "Swiss Kitchen Minimal" (Version 3 wireframes A1–A3). Step text `--v1-step: clamp(28px,4.2vh,50px) × font-scale × --fit`. |
| `js/pointer.js` | `createPointer({screenEl,cursorEl,onActivate,onGrabMiss})`: hit-tests `[data-gesture]` with 12 px invisible padding, dwell (`data-dwell` override, default 900 ms), grab = instant activate, Midas-touch guard (dwell suspended after activation/screen change until the cursor moves). |
| `js/ui_helpers.js` | Shared view helpers (`esc`, `icon`, `g()` attribute builder, labels) passed to views as `helpers`. |
| `js/views/variant1_view.js` | Variant 1 view (Home / Overview / Focus / Closure). `fitStep()` shrinks text in 0.04 steps (max 16) only if the step body would overflow. |
| `js/views/placeholder_view.js` | Variants 2/3 placeholder ("coming in V2"). |
| `js/app.js` | Controller: store, effects (sound/speak/persist), TTS, voice, gesture events → actions, variant loading, 250 ms `TIMER_TICK`, first pointer/key unlocks audio + starts voice. Dev handle `window.TK` (`dispatch, store, derive, simulateGesture, submitVoice, toggleVoice, switchVariant, resetAll, demo.runWalk(n), log, status`). |
| `js/demo_controls.js` | `[D]` console (simulated gestures, typed voice → same `parseCommand` path, statuses, reset), `[C]` clean mode, keys ←/→ swipe, Enter grab, +/- font, V voice, 1/2/3 variant; Guided Walkthroughs ① full flow ② step-1 swipe-right boundary ③ 10 s voice timer, each returning `{pass, checks[]}`. |
| `tools/heartbeat.sh`, `tools/watchdog/` | Agent heartbeat (`bash tools/heartbeat.sh "<task>" [running|idle]` → `.heartbeat`, gitignored) + Windows scheduled-task watchdog that toasts the user if it is stale > 15 min. |
| `screenshots/v1/` | `home, overview, focus, focus_drawer_timer, focus_160, closure` (1280×800) + `home_1920x1080` — headless Chrome captures. |

Recipes (from `../05_Project_Design_Report/figures/draw_wireframes_v2.py:111-113`): Fried Rice 15 min, Pancakes 20, Tomato & Egg 10, Beef Stew 90, Cookies 35, Corn Soup 25, Curry 40, Salad 10. `quick` tag = ≤15 min → Fried Rice, Tomato & Egg, Salad. Fried Rice has 8 steps with "Add the rice and stir for 5 minutes." as step 3 (matches wireframe A3 "Step 3 of 8").

Palette (`draw_wireframes_v2.py:16-22`): `INK #222222`, `SUB #666666`, `FILL #F1F1F1`, `LINE #A0A0A0`, `DARK #333333`, `ACCENT #D9480F`, `ACCENT_LIGHT #FFE8DC`; image placeholder grey `#E2E2E2` (line 47); font Segoe UI (line 23).

Wireframe UI labels worth reusing (same file): Home "Recipes", search placeholder `Search a dish ...   or say "Search fried rice"`, "Mic", "Saved (n)", status strip "Camera: hand detected      Mic: listening"; Overview "< Back", "Save", "15 min | 2 servings | Easy", "Ingredients", "Steps", "Start cooking"; Focus "Ingredients", "Step 3 of 8", "Timer 04:32", "STEP 3", "Ingredients for this step: …", "< >", progress dots, "TTS: reading", "Repeat", "A-", "A+", accent edge glow on recognised command (A3_NOTES line 198).

## 3. Verified Results (Commands, Exit Codes, Real Observations ONLY)
- `node --test 'tests/*.test.mjs'` → exit 0; `# tests 15 # pass 15 # fail 0` (Node v22.23.5, Linux). `node --test` (no args) → same 15/15.
- `node --test tests/` (directory form, as originally specified) → **fails on Node 22** with `Cannot find module '.../tests'` — Node 22 does not accept a directory argument. Use the two commands above.
- Local `python3 -m http.server` → `index.html` 200 `text/html`, `js/state.js` 200 `text/javascript`.
- Headless Chrome (`google-chrome --headless=new --dump-dom`, Linux) on the placeholder → `State module OK: Opened Fried Rice (screen: overview).` (ES module import works in a browser).
- Windows host check (python script via SSH): `python` = 3.10.20, `py` = 3.12.10; `mimetypes.guess_type('a.js')` = `application/javascript` (OK for modules), **`a.mjs` = `text/plain`** (would break browser module loading); Chrome present at `C:\Program Files\Google\Chrome\Application\chrome.exe`; synced file `D:\Documents\CityU\CS3483\06_Prototype\js\state.js` exists.
- `git ls-files --eol Start_Demo.bat` → `i/lf w/crlf attr/text eol=crlf`.

**V1 first half (#2), 2026-11-29 ~17:45 HKT, commit `444c565`:**
- `node --test` (Node v22.23.5, Linux) → `# tests 38` `# pass 38` `# fail 0` `# cancelled 0` `# skipped 0`.
- ml5 1.4.0 API checked by grep in `vendor/ml5.min.js`: handPose options include `maxHands` (default 2) and `flipped` (alias of `flipHorizontal`); default runtime `tfjs`; `this.ready=…loadModel()`; `detectStart(image, callback)` / `detectStop()`. With p5 present, ml5 registers a p5 `init` hook that wraps `ml5.handPose` in a preload helper whose `.ready.then()` has no catch — hence the model is requested **before** `new p5(...)`.
- Headless Chrome 158 (`google-chrome --headless=new`, driven over CDP), throwaway page `tmp/check.html` (gitignored) importing all 5 browser modules (`audio_feedback, voice_engine, gesture_engine, state, voice_parser`), served by `python3 -m http.server`:
  - Libraries loaded from vendor first: `p5=1.11.13 ml5=1.4.0`, URLs `…/vendor/p5.min.js`, `…/vendor/ml5.min.js`.
  - `store screen=home`; `parseCommand('go back',{screen:'focus'})` → `{"type":"PREV_STEP","source":"voice"}`; `voice.submit('set a timer for two and a half minutes')` → `TIMER_ADD durationMs 150000 label "2 min 30 s timer"`; voice `supported=true status=idle`; TTS `supported=true`.
  - `simulate({type:'swipe',dir:'left'})` → onEvent received `{"type":"swipe","dir":"left","simulated":true,…}`; `simulate({type:'grab'})` also delivered.
  - Two `start()` calls return the same Promise (`idempotent: true`).
  - Run A, no camera device: statuses `loading,no-camera,stopped,loading,no-camera,stopped` (`NotFoundError`).
  - Run B, fake camera (`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`), internet available: `loading,loading,ready,stopped,loading,loading,ready,stopped`; 1 PiP canvas; stop()+start() reached `ready` again.
  - Run C, fake camera + external DNS blocked (`--host-resolver-rules`): `…model-error…` with message `Hand model failed to load (Failed to fetch)`; restart retried the download and again gave `model-error`.
  - Console in all runs: **no uncaught exceptions, no unhandled rejections**. Only browser/library noise: `AudioContext was not allowed to start` (no user gesture in headless), ml5 banner, `Initialization of backend webgpu failed` (tfjs falls back to WebGL), software-WebGL deprecation warning, favicon 404, and in run C the tfhub.dev `ERR_NAME_NOT_RESOLVED`.

**V1 close (#3), 2026-11-29 ~18:20 HKT, commits `b02a95c`, `dead7fa`:**
- `node --test` (Node v22.23.5) → `# tests 38` `# pass 38` `# fail 0` `# cancelled 0` `# skipped 0`.
- Headless Chrome 158.0.8127.36 (`--headless=new`, CDP over Node's built-in WebSocket, `--use-fake-ui-for-media-stream`, no camera device → camera chip "not found") + `python3 -m http.server 8791`, `app.html?variant=1`. Assertions (all PASS at 1280×800; the 15 non-walkthrough ones also PASS at 1920×1080):
  - Variant 1 loads; 8 home cards; every visible `[data-gesture]` target ≥ 56 px.
  - Real key events: `D` shows console + switcher; `C` → console, switcher, dev chip `display:none`, PiP + status bar still shown; first key sets `audio.unlocked`.
  - Overview + `←` key (gesture swipe-right path) → Home.
  - Focus step 1 + simulated swipe right → stays Focus step 1, badge "Already at step 1 — say "Exit" to return to overview", `edge--info`.
  - Prev at step 1: `aria-disabled="true"`, visible, dashed border; enabled at step 2.
  - Unrecognised voice ("banana helicopter") → badge kind `error`, icon + dashed border + text `Didn't catch "banana helicopter". Try "Next step", "Repeat" or "Set timer for 5 minutes"`, `edge--error`, Heard chip updated.
  - Ingredients hot zone (`data-dwell="600"`): simulated cursor held on it → still closed at ~400 ms, opened after 612 ms (wall clock incl. CDP latency).
  - Grab while hovering Next → next step instantly; pinch up → `FONT_UP`; mouse `.click()` on Exit → Overview.
  - Guided walkthrough ① PASS (9/9 checks), ② PASS (6/6), ③ PASS (5/5): 10 s voice timer done after **10.3 s on the real clock (no faked time)**, `timerDone` sound + "Timer finished…" speak effect emitted, "cancel timer" dismissed it.
  - Font fit sweep, all 8 recipes × every step, levels 85 % and 160 %, drawer closed/open: **0 overflow, 0 clipped** at both sizes. Fried Rice step 3: 160 % = 53.8 px at 1280×800, 72.6 px at 1920×1080. Auto-shrink (`data-fit`) only kicks in at 1280×800 + 160 %: min 0.84 (cookies #2) without drawer, **0.56 (beef-stew #2) with the drawer open**; none at 1920×1080.
- Console in every run: **zero app errors / exceptions / unhandled rejections**; only library noise = ml5 v1.4.0 banner (`console.log`).
- Screenshots viewed and compared with `../05_Project_Design_Report/figures/final/A1_home.png`, `A2_overview.png`, `A3_focus_mode.png`: Home 4×2 grid + search/Mic/Saved row + status strip match; Overview Back/title/Save, image, meta line, dotted-leader ingredients, full steps list, dark Start cooking match; Focus top bar (Exit + Ingredients left, "Step 3 of 8" centre, timer right), large step card, progress dots, Prev / Read-Repeat / A− % A+ / Next match the layout. Intentional deviations: step text left-aligned (wireframe centred), explicit Exit + Next/Prev buttons instead of `<`/`>` arrows, cheat-sheet "Say" row, search hint says "Search curry".
- Server and Chrome stopped after the runs (`pgrep` empty).

## 4. Known Issues / Unverified Items (Need User Webcam/Mic Check)
- **V1 UI with a real webcam, real mic, real TTS audio and real hand dwell/grab/swipe/pinch has NOT been human-tested** — all V1 checks above used simulated gesture events, typed voice transcripts and headless Chrome without a camera.
- The feedback badge (`#toast`) sits centred over the status bar and hides the Mic/Heard chips for 2.6 s (ok/info), 4.2 s (error), 5 s (timer). The badge itself repeats the transcript on errors, but the Heard chip is not visible during that time.
- At 1280×800 with the Ingredients drawer open and 160 % text, long steps auto-shrink to as low as 0.56× (≈ 90 % effective size) to avoid clipping; the % label still says 160 %.
- Closure screen still shows the timer hint "Say "Set timer for 5 minutes"" in the top bar (harmless, slightly off-context).
- `Start_Demo.bat` still points at `index.html` (interim launcher); #4 replaces index.html with the 3-card launcher.
- `Start_Demo.bat` **not executed on Windows** (would open a server + Chrome on the user's desktop). Unverified: Python detection, the 1.5 s wait, Chrome launch. Expected caveat: a second double-click while the first server window is open makes the new server fail with "port in use"; the browser still opens against the old server.
- Browser modules must use the `.js` extension (never `.mjs`) because Python's `http.server` on the user's Windows serves `.mjs` as `text/plain`. Teammates' PCs could also have a registry mapping of `.js` → `text/plain`; if a page loads blank with a MIME error in DevTools, that is the cause (fix: a tiny custom server script that forces `text/javascript`).
- **Real webcam, real microphone and real TTS output are untested** (headless only: fake camera with no hand in view, so no actual cursor/grab/swipe/pinch was produced from live keypoints; thresholds in `DEFAULT_GESTURE_OPTS` are tuned only against synthetic keypoints). Web Speech recognition in Chrome needs Google's online service — offline/VPN-blocked = `error` status.
- **ml5 hand-model weights still need the network** (tfhub.dev, first load; then browser cache). Blocked network → `model-error`; the simulated gesture buttons are the fallback. Not vendored.
- After `model-error` the PiP stays up; to retry call `stop()` then `start()` (`start()` while running is a no-op).
- `audio.unlocked` / `unlock()` = "AudioContext created", not "running": before a user gesture the context is suspended and `play()` is silent (it calls `resume()`).
- ml5 1.4.0 logs `Initialization of backend webgpu failed` on machines without WebGPU; harmless (WebGL fallback) but visible in DevTools.
- SVG illustrations were only checked structurally (viewBox, no external URLs), not looked at visually.

## 5. Key Decisions Made (ADRs)
1. **Strict 3-level depth**: `SCREENS = {HOME, OVERVIEW, FOCUS}`. Completion = `completed: true` inside FOCUS (Closure view), not a 4th screen.
2. **Swipe semantics (resolves conflict in the team report)**:
   - FOCUS: `SWIPE left` = next step, `SWIPE right` = previous step. At step 0, `SWIPE right` / `PREV_STEP` / `BACK` = no-op: stays in FOCUS, `lastFeedback = {kind:'info', message:'Already at step 1 — say "Exit" to return to overview'}`, `sound:error`. Only `EXIT_FOCUS` leaves FOCUS.
   - `BACK` inside FOCUS = previous step (spoken "Go back"); voice "Exit" / "Back to overview" must map to `EXIT_FOCUS`.
   - OVERVIEW: `SWIPE right` or `BACK` → HOME. `SWIPE left` → info hint.
   - HOME: swipes are no-ops with info hint.
   - `NEXT_STEP` on last step → `completed=true` + speak "Recipe complete. Enjoy your <name>! …"; `PREV_STEP` from completed → last step.
3. **Reducer contract**: `reduce(state, action)` is pure, never mutates, never reads the clock (`action.now`). `effects` is reset on every call to only this action's effects. State is JSON-serialisable. Extra field beyond the spec: `nextTimerId` (timer ids are `t1`, `t2`, …).
4. **Effects** (UI layer performs them in array order):
   - `{kind:'sound', name:'confirm'|'error'|'timerDone'}` — `nav` is reserved but not emitted; every successful change emits `confirm`.
   - `{kind:'speak', text}`, `{kind:'cancelSpeech'}`, `{kind:'pauseSpeech'}`, `{kind:'resumeSpeech'}` (the last two are added beyond the spec, needed for `TTS_PAUSE`/`TTS_RESUME`).
   - `{kind:'persistSaved', saved}` — UI writes it to localStorage and passes it back via `initialState({saved})` (unknown ids are dropped).
5. **Feedback**: `lastFeedback = {kind:'ok'|'error'|'info', message, source: action.source ?? 'system', at: action.now ?? null}`. `ok` = changed (confirm sound); `info` = no-op with a hint (error sound for boundary hits, silent for harmless repeats such as "Already on Home"); `error` = invalid input / `UNRECOGNISED` (message `Didn't catch "<transcript>". <hint>`, with a default per-screen hint such as `Say "Next step", "Repeat" or "Exit"`).
6. **Actions**: `OPEN_RECIPE{id}`, `BACK`, `GO_HOME`, `START_COOKING`, `EXIT_FOCUS`, `NEXT_STEP`, `PREV_STEP`, `SWIPE{dir}`, `TOGGLE_SAVE|SAVE|UNSAVE{id?}` (default = current recipe; `id` lets Home cards save), `SEARCH{query}` (refused in FOCUS; from OVERVIEW it goes to HOME), `SET_FILTER{filter}`, `OPEN|CLOSE|TOGGLE_INGREDIENTS` (needs a recipe), `FONT_UP|FONT_DOWN|SET_FONT{level}` (clamped 0..4), `TIMER_ADD{durationMs,label,now}`, `TIMER_TICK{now}`, `TIMER_PAUSE|TIMER_RESUME{now,id?}` (no id = all), `TIMER_CANCEL{id?}` (no id = all, also dismisses done timers), `TTS_PLAY|TTS_PAUSE|TTS_RESUME|TTS_REPEAT|TTS_STOP|TTS_MUTE_TOGGLE`, `TTS_STATUS{status}` (engine report; never overrides a user mute; no sound/feedback), `SET_TTS_RATE{rate}` (snaps to 0.9/1.0/1.15), `UNRECOGNISED{transcript,hint}`, `RESET` (keeps `saved`). Any action can carry `source: 'voice'|'gesture'|'sim'|'system'`.
7. **TTS state**: set to `speaking` optimistically whenever a `speak` effect is emitted; the engine should dispatch `TTS_STATUS{status:'idle'}` on utterance end. When muted, step entry still emits `cancelSpeech` but no `speak`; timer-done still emits `sound:timerDone` but no `speak`.
8. **Timers**: `TIMER_TICK` returns the same state object when nothing changed and effects are already empty (cheap to call every 250 ms). Pause stores `remainingMs` and sets `endAt:null`; resume sets `endAt = now + remainingMs`. `derive(state, now)` gives live `remainingMs` and sorts `activeTimers` done-first, then by time left.
9. **`derive(state, now?)`** returns: `screen, recipe, isSaved, step, stepIndex, stepNumber, stepCount, stepIngredients[{name,qty}], completed, canPrev, canNext, isLastStep, visibleRecipes, fontScale, activeTimers, tts, lastFeedback`. `canPrev` is false at step 0 (show a disabled, not hidden, button).
10. **Search**: `normaliseText` maps `&`→`and`, strips punctuation and spoken fillers (`search, find, show, me, for, open, the, recipe, please…`); every query word must match the name/id/tags/ingredients, plural-tolerant. "tomato and egg" → Tomato & Egg only; "egg" → Fried Rice, Pancakes, Tomato & Egg, Cookies, Corn Soup.
11. Followed mp-prototype LOGIC.md ideas (pure liftable module, no DOM, scenario-style walkthroughs in tests); its "don't add tests" anti-pattern was overridden by the explicit V0 requirement.
12. **Gesture event shapes** (from `gesture_core.js`, consumed by the UI via `onEvent`; `simulate()` uses the same shapes and adds `simulated:true`):
    - `{type:'cursor', x, y, visible, busy, grabbing, t}` every frame, x/y in 0..1 screen space (mirrored, "as the user sees themself").
    - `{type:'hand', present, t}` on change (absence debounced 300 ms). Engine maps it to status `tracking`/`ready`.
    - `{type:'grab', x, y, t}` (closed fist, edge-triggered) / `{type:'release', t}`.
    - `{type:'swipe', dir:'left'|'right', t}` → dispatch `SWIPE{dir}` (ADR 2 semantics).
    - `{type:'pinch', dir:'up'|'down', ratio, t}` → `FONT_UP` / `FONT_DOWN` (starts only from an engaged pinch).
    - While `busy` (swipe building or 900 ms post-swipe cooldown) grab is blocked, pinch frozen, and the UI must pause dwell (`createDwellTracker().update(id, t, {paused: busy})`).
13. **Dwell**: 900 ms for buttons/cards (the `createDwellTracker` default), 600 ms for ingredient chips (`createDwellTracker({ms:600})`, lower risk, frequent). Grab = instant select of the hovered target.
14. **Voice parser decisions**: rules are per screen, first match wins. In FOCUS: "go back"/"previous"/"back" = `PREV_STEP` (never exit); "back to overview"/"exit"/"leave cooking"/"stop cooking" = `EXIT_FOCUS`; **"go home"/"home"/"main menu" in FOCUS = `EXIT_FOCUS`** (one level up, so a stray "home" never loses the cooking position); bare "stop"/"close"/"finish" are NOT exit (stop reading / close panel). Timer phrases are tested before bare "pause"/"stop"; "read slower" before "read". In HOME/OVERVIEW "go home" = `GO_HOME`, "back" = `BACK`. `parseDuration` accepts digits and words ("two and a half minutes" = 150000 ms). Unknown input → `UNRECOGNISED` with a hint valid on the current screen.
15. **Library loading order**: if `window.p5`/`window.ml5` are absent, load local `vendor/p5.min.js` then `vendor/ml5.min.js` (p5 first: ml5 detects p5 at load time); CDN fallback (jsdelivr p5@1.11.13, unpkg ml5@1.4.0) only if vendor fails. The hand model is requested before the p5 instance exists and cached across stop/start; failures map to `model-error` without throwing.
16. **Browser modules use `.js`**, tests use `.mjs` (Node only) — see Known Issues on Windows MIME.
17. **View interface**: `js/views/variant${n}_view.js` exports `createView({root, dispatch, helpers})` → `{render(state, vm), destroy()}`. `vm = derive(state, now)` plus `vm.app` (mic/camera status). Views render HTML strings into `root` and never attach their own click handlers for actions — `app.js` owns ONE delegated click handler, and `pointer.js` the hand cursor, both reading the same attributes. Views may keep local DOM-only behaviour (search submit, step fit) and must remove listeners in `destroy()`.
18. **`data-gesture` conventions**: `data-gesture="<ACTION_TYPE>"` (a `state.js` action) or `data-gesture="app:<cmd>"` (controller command, e.g. `app:mic`, `app:variant`), optional `data-args='<json>'` merged into the action, optional `data-dwell="600"` (default 900 ms). Targets get 12 px invisible hit padding and must be ≥ 56 px. Disabled = `aria-disabled="true"` (still visible, dashed, selecting it dispatches anyway so the reducer explains the no-op) — never `hidden`/`display:none`.
19. **Watchdog / heartbeat rule**: every agent runs `bash tools/heartbeat.sh "<what now>"` at start, after every commit and at least every ~8 min during long checks (the mount is `noexec`, so always via `bash`); at the end `bash tools/heartbeat.sh "<agent> done, awaiting main agent verification" idle`. The Windows watchdog alerts the user if `.heartbeat` is stale > 15 min while `running`.
20. **Headless verification recipe**: `python3 -m http.server <free port> --bind 127.0.0.1`; `google-chrome --headless=new --remote-debugging-port=… --user-data-dir=<scratch> --use-fake-ui-for-media-stream`; drive via CDP (`Runtime.evaluate` on `window.TK`, `Input.dispatchKeyEvent` for real keys, `Page.captureScreenshot`); run `await TK.demo.runWalk(1|2|3)` for the scenario checks. Do not `pkill -f` with a pattern that also matches your own shell command.

## 6. Exact Next Step for Incoming Agent (DO NOT RESTART FROM #1)
- Resume at: **Sub-Agent #4 (V2)** — V1 is complete (main agent tags `V1` after verifying).
- Verify first: `git status && git log -n 5 --oneline`; `node --test` must show 38/38; run `bash tools/heartbeat.sh "Sub-Agent #4 start"`.
- Build **Variants 2 and 3** as `js/views/variant2_view.js` / `variant3_view.js` (+ `css/variant-2-*.css`, `css/variant-3-*.css`) using the same view interface (ADR 17) and `data-gesture` conventions (ADR 18). They must differ **structurally** (layout/navigation model/feedback placement), not just in colour — same `state.js` reducer, voice parser and gesture events. Replace `placeholder_view.js` usage in `app.js` `VARIANTS`.
- Finish the floating **switcher** (keys 1/2/3, keeps state across switches) and replace `index.html` with a **3-card launcher** (one card per variant → `app.html?variant=n`).
- Write `Teammate_Vote_Message.txt` (how to run, what each variant tests, how to vote).
- Verify headless like #3 (ADR 20): both new variants at 1280×800 + 1920×1080, zero app console errors, walkthroughs ①②③ PASS in each variant, screenshots in `screenshots/v2/`, `screenshots/v3/`; update this file; commit + push after each step.
