# Gap Checklist Audit — #V5-1 (Final Report + Video), Group 1

Checked against tag `V4` (code; line pointers re-checked and real dish photographs added at tag `V6`) and the #V5-1 documents in `docs/`. Code citations are verified line-by-line by `tools/verify_docs.py` (every `file:line` below also appears with its expected text in Appendix A of the report). Screenshots are in `screenshots/v4/`. Video timestamps refer to `Video_Demo_Script_5min.md` / `Video_Demo_Captions.srt`.

Status: **Done** = in V4 code and in the documents · **Doc** = documentation only (no code needed) · **TODO** = the group must act · **Check** = needs a person with the real webcam / microphone.

**Groupmate draft:** no AI-drafted Final Report was found in `99_Other`, `03_Assignments`, `05_Project_Design_Report` or any other course folder (searched all file names for "final", "draft", "report"). The "teammate" rows T1–T7 below are the known problems listed in the #V5-1 brief; they are fixed in this master draft.

## A. Professor comments on the Project Design Report (Prof. Raymond Wong)

| # | Requirement | Status | V4 code | Screenshot | Report | Video |
|---|---|---|---|---|---|---|
| P1a | Show how users **access ingredient details** while following a cooking step | Done | `js/views/variant1_view.js:268` (0.6 s dwell), `js/views/variant1_view.js:289` (highlight step items), `js/views/variant1_view.js:295` + `js/voice_parser.js:424` + `js/state.js:467` (Read ingredients) | `06_focus_ingredients_drawer.png`, `04_focus_clean.png` (step tags) | §3.4, §2.3 | 1:12–1:40 |
| P1b | Show how users **interact with timers** while following a cooking step | Done | `js/views/recovery_ui.js:116`–`js/views/recovery_ui.js:120` (row buttons: +1 min, −1 min, Pause, Check, Cancel), `js/views/recovery_ui.js:131` (new 1, 3 or 5 min), `js/voice_parser.js:354` (voice: set timer), `js/voice_parser.js:418` + `js/state.js:448` (voice: check timer), `js/state.js:338` (alarm) | `07_focus_timers_panel.png` | §3.5 | 1:41–2:15 |
| P2a | Recovery from **unrecognised** commands, beyond audio-visual confirmation | Done | `js/voice_parser.js:437`, `js/voice_parser.js:451` (Did you mean…?), `js/views/recovery_ui.js:73` (Heard "…") | `09_focus_recovery_unrecognised.png` | §3.6 layer 1, §5.4 | 2:16–2:38 |
| P2b | Recovery from **incorrectly interpreted** commands | Done | `js/state.js:574` (Undo), `js/state.js:597` (timers resume from shown time), `js/voice_parser.js:394` ("Undo / Cancel that / Wrong command"), `js/app.js:30` (5 s Undo bar) | `08_focus_undo_bar.png` | §3.6 layer 2, §5.4 | 2:39–2:53 |
| P2c | Prevention for risky / ambiguous commands | Done | `js/state.js:387` (cancel ≥ 2 timers asks), `js/state.js:609` ("open egg" pick one) | `10_focus_confirm_cancel_timers.png`, `11_home_disambiguate_open_egg.png` | §3.6 layer 3 | 2:54–3:03, 3:14–3:19 |

## B. Canvas requirements

| # | Requirement (Canvas wording) | Status | Evidence | Report / video |
|---|---|---|---|---|
| C1 | 1. A detailed analysis of the user community of your interface | Doc | personas, Shneiderman's three user types, diversity, environment | §1 |
| C2 | 2. Description of the final structure … and the relationships between the individual interface screens | Done | `js/state.js:13`, `js/state.js:247`, `js/app.js:309` | §2 · video 0:15–0:42 |
| C3 | 3. Presentation of the layout of the important interface screens … in the form of screenshots | Done | 12 screenshots `01_home` … `12_focus_closure` (`01`, `02`, `03`, `11` re-captured at V6 with dish photos, `js/views/variant1_view.js:32`) | §3 · video 0:15–3:19, 4:21–4:40 |
| C4 | 4. A detailed justification of your design based on the theories, principles and guidelines | Doc | 13 subsections with lecture file + page | §4 · video 3:21–3:58 |
| C5 | 5. Description of the alternative modality of interaction that you have implemented | Done | gesture + voice tables with thresholds | §5 · video 3:59–4:19 |
| C6 | 6. Possible future extensions of your current design | Doc | 7 extensions | §6 |
| C7 | 7. Updated responsibility of each group member | **TODO** | design-report roles copied; final-stage column empty | §7 |
| C8 | Video highlights items 2, 3, 4, 5 | Done | every script row names its report item | script |
| C9 | Video not longer than 5 minutes | Done | narration ends 4:40 (`tools/verify_docs.py`) | script, SRT |
| C10 | Suitable narration and captions in English | Done | English narration column = SRT text, 57 cues | SRT |
| C11 | Suggested format mp4 | **TODO** | export the edited video as .mp4 (H.264 video, AAC audio) | — |
| C12 | Indicate tutorial session + names of all members (announcement "Submission of project design report") | **TODO** (session) / Done (names + IDs) | cover block banner | report cover |
## C. Teammate / groupmate-draft problems

| # | Problem | Status | V4 code | Screenshot | Report | Video |
|---|---|---|---|---|---|---|
| T1 | "Swipe Right" meant both previous step and leave Focus | Done | `js/state.js:247` (Focus swipe = step), `js/state.js:229` (step 1 stays), `js/state.js:235` (voice "Go back" = previous step) | `04_focus_clean.png` | §2.2 | 3:04–3:13 |
| T2 | Shneiderman #2 must use the lecture wording "Cater to universal usability" | Doc | Theories and Principles.pdf p.32 | — | §1.3, §4.1 | 3:21–3:58 (callout) |
| T3 | Centred multi-line step text | Done | `css/variant-1-v3.css:253` (left), wireframe A3 was centred (`draw_wireframes_v2.py` line 175) | `04_focus_clean.png`, `05_focus_font_zoom.png` | §4.3 | 0:44–1:11 |
| T4 | Missing hearing impairments and kitchen noise | Doc + Done | `js/audio_feedback.js:4`, `js/audio_feedback.js:16`, `js/audio_feedback.js:17` | `07_focus_timers_panel.png` | §1.4, §4.5, §5.5 | 3:21–3:58, 3:59–4:19 |
| T5 | Missing taught frameworks | Doc | see B1–B9 | — | §4 | 3:21–3:58 |
| T6 | Missing tutorial session | **TODO** | — | — | cover banner | — |
| T7 | Stray LaTeX right-arrow commands (backslash + "rightarrow") | Done | 0 occurrences in all 4 documents (`tools/verify_docs.py`) | — | all | — |
## D. Course-material gaps B1–B9 (taught content the report must use)

| # | Taught content (file, pages) | Status | V4 code | Screenshot | Report | Video |
|---|---|---|---|---|---|---|
| B1 | Eight Principles + novice / intermittent / expert users (Theories and Principles.pdf pp.31–42) | Doc | `js/state.js:574` (#6 reversal), `js/state.js:387` (#5 prevention) | `08`, `10` | §1.3, §4.1 | 2:16–3:19 |
| B2 | Goals of UI design: learn time, speed, errors, retention, satisfaction (Human_Factor.pdf pp.7–9) | Doc (targets not measured) | — | — | §4.2, §6 | — |
| B3 | Gestalt, colour blindness, size, eye movement (Human_Factor.pdf pp.29–44) | Done | `js/recipes.js:14`, `js/recipes.js:16` (dots + word), `css/variant-1-v3.css:253` | `01_home.png`, `02_home_filter_easy.png` | §4.3 | 0:15–0:42 |
| B4 | Hearing, users with disabilities, elderly users (Human_Factor.pdf pp.45–46, 54, 56) | Done | `js/audio_feedback.js:16`, `js/state.js:14` (text zoom), `css/base.css:19` (56 px) | `05_focus_font_zoom.png` | §1.4, §4.5 | 0:44–1:11, 3:21–3:58 |
| B5 | Memory; recognition over recall (Human_Factor.pdf pp.49–52; Guidelines.pdf p.2) | Done | `js/voice_parser.js:37` (visible commands) | `04_focus_clean.png` | §4.4 | 0:44–1:11 |
| B6 | OAI model, task analysis, design by action frequency (Theories and Principles.pdf pp.1, 6–7) | Doc | `js/views/variant1_view.js:268` (frequent action = short dwell) | `06_focus_ingredients_drawer.png` | §4.6 | — |
| B7 | Stages of action, gulfs of execution and evaluation (Theories and Principles.pdf pp.27–30; NUI pdf p.1) | Done | `js/views/recovery_ui.js:73` (Heard "…"), `js/voice_parser.js:338` (many phrasings) | `09_focus_recovery_unrecognised.png` | §4.7 | 2:16–2:38 |
| B8 | Fitts' law, Hick's law, depth vs breadth, C-D ratio (Guidelines.pdf pp.9–11, 45–47; NUI pdf pp.5–8) | Done | `css/base.css:19`, `js/pointer.js:19`, `js/gesture_core.js:35` | `01_home.png` | §4.8, §4.9 | 3:21–3:58 |
| B9 | Secondary windows, message boxes, disable-not-remove, progress indicators, NUI devices, recognition errors (Guidelines.pdf pp.22, 29–40, 71; NUI pdf pp.20–26; Introduction pdf p.50) | Done | `css/base.css:155`, `js/views/timer_pager.js:42`, `js/gesture_engine.js:224` | `06`, `07`, `09` | §4.10–§4.13 | 1:12–2:15, 3:21–3:58 |
## E. Still open (cannot be closed by documents)

| # | Item | Owner | Status |
|---|---|---|---|
| O1 | Real webcam: cursor, 0.6 s and 0.8 s dwell, swipe, pinch-and-move on the V8 build (closed-fist grab retired) | group (recording PC) | **Check** — dwell/swipe/pinch calibrated on real hardware in V7/V8 |
| O2 | Real microphone in a noisy room; TTS audible; earcons audible | group | **Check** — V10 neural voices (edge-tts EN + Cantonese) verified by automated tests and headless Chrome, not yet by ear |
| O7 | V10/V11 static neural voice pack & server fallback (`js/voice_engine.js:334`, `tools/demo_server.py`; report §4.14, §5.3) | Group 1 | **Pass** — pre-synthesised `assets/tts/` pack (en-US Emma + zh-HK HiuGaai) verified instant locally and on static hosting; optional Doubao-Seed-TTS-3.0 endpoint also verified HTTP 200 |
| O3 | Tutorial session on the cover | group | **TODO** |
| O4 | §7 final-stage contributions | group | **TODO** |
| O5 | Export .mp4 ≤ 5:00 with English captions (burnt-in or caption track) | group | **TODO** |
| O6 | Convert the Markdown report to the submission format (Word or PDF), insert the 12 screenshots at the captions | group | **TODO** |
