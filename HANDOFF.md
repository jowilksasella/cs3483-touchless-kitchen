# CS3483 Prototype — Agent Handoff State
- **Updated At (HKT)**: 2026-11-29 17:10
- **GitHub Private Repo**: https://github.com/jowilksasella/cs3483-touchless-kitchen
- **Current Branch / Latest Commit**: `main` / `1d8a609` (last code commit; the commit adding this HANDOFF.md comes directly after it — run `git log -n 1` for the exact head)
- **Latest GitHub Release**: `V0` (to be tagged by main agent after verification)
- **Master Plan Reference**: `C:\Users\Administrator\.gemini\antigravity\brain\5021f3cb-0fd3-4d12-bbeb-0324c67d3fd4\CS3483_Opus_Execution_Plan.md`

## 1. Sub-Agent Queue Progress
- [x] #1 (V0): `js/recipes.js` (8 recipes + search), `js/state.js` (pure reducer/store/derive), `tests/state.test.mjs` (15 passing), `Start_Demo.bat`, `README_HOW_TO_RUN.txt`, placeholder `index.html`, this file
- [ ] #2 (V1前半): audio_feedback.js, voice_engine.js, gesture_engine.js, vendor/
- [ ] #3 (V1收口): app.html, base.css, Variant 1, demo_controls.js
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

## 4. Known Issues / Unverified Items (Need User Webcam/Mic Check)
- `Start_Demo.bat` **not executed on Windows** (would open a server + Chrome on the user's desktop). Unverified: Python detection, the 1.5 s wait, Chrome launch. Expected caveat: a second double-click while the first server window is open makes the new server fail with "port in use"; the browser still opens against the old server.
- Browser modules must use the `.js` extension (never `.mjs`) because Python's `http.server` on the user's Windows serves `.mjs` as `text/plain`. Teammates' PCs could also have a registry mapping of `.js` → `text/plain`; if a page loads blank with a MIME error in DevTools, that is the cause (fix: a tiny custom server script that forces `text/javascript`).
- No camera/mic/TTS code yet (V1). Speech wording is in the reducer; real voice output is unverified.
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

## 6. Exact Next Step for Incoming Agent (DO NOT RESTART FROM #1)
- Resume at: Sub-Agent #2
- Immediate command to verify workspace first: `git status && git log -n 5 --oneline`
- Then `node --test` must still show 15/15 pass. Build `audio_feedback.js`, `voice_engine.js`, `gesture_engine.js` (+ `vendor/`) as producers of the actions in ADR 6 and consumers of the effects in ADR 4; do not change `state.js` names. Voice parser (incl. `parseDuration`) belongs in V1, not in `state.js`.
