# CS3483 Multimodal Interface Design — Project Final Report (Master Draft)

## Touchless Kitchen Interface

| | |
|---|---|
| **Group** | Group 1 |
| **Members** | CHEUNG HIU YING (57845517) · CHUNG YUK YING (59285959) · LAM YIN LOK (59297590) · LEE CHUN KIT (57306141) |
| **Tutorial session** | **[TODO: Select Tutorial Session — Monday 15:00 or Monday 21:30]** |
| **Lecturer** | Prof. Raymond Wong |
| **Submission** | Canvas "Project Final Report", due 5 Dec 2026 23:59 HKT |
| **Prototype version** | Git tag `V4` (locked single app "Warm Classic Drawer") plus tag `V6` (real dish photographs with an SVG fallback); this draft was released with tag `V5` and updated with tag `V6` |

> **TODO for the group (must fix before submission).** The Canvas announcement "Submission of project design report" asks every group to "indicate your tutorial session (Monday 15:00 or Monday 21:30) and include the names of all group members". The session is not recorded anywhere in our files. Hint only: the Canvas export in `03_Assignments` lists the tutorial submissions as "Tutorial 2–7 (15:00-15:50, Monday)", which suggests Monday 15:00 — **confirm before ticking**.

**How this draft is organised.** Sections 1–7 follow the seven "Suggested contents" of the Canvas page *Project Final Report*, in the same order and wording. Every claim about the prototype points to a source line (`file:line`, checked against tag `V4`; full list in Appendix A). Every claim about a theory points to a CS3483 lecture file and slide page (e.g. *Guidelines.pdf p.45*). Two comments from Prof. Wong on our design report are answered explicitly in §3.4–§3.6 and §5.4.

---

## 1. A detailed analysis of the user community of your interface

### 1.1 The problem space

Cooking is a hands-busy, eyes-busy task. Hands are wet, oily or covered in flour, so touching a tablet is unhygienic and can damage the device. The cook's eyes and attention belong on the pan, not on a screen across the counter. The kitchen is also loud: an extractor fan, sizzling oil and running water mask speech and soft sounds. Our project description set four goals: solve the "dirty hands" problem, keep cooking efficient, reduce cognitive and memory load, and serve a wide range of users (Project Description, Group 1).

### 1.2 User groups (from our Project Design Report) and illustrative personas

The design report identified four user groups: home cooks with soiled hands, older adults, people with visual impairments, and culinary enthusiasts. The personas below are illustrative composites built from those groups; they are design tools, not interview data.

| Persona | Group | Context and needs | What the interface gives them |
|---|---|---|---|
| **Mei, 34, working parent** | Home cook (novice to intermittent) | Cooks quick dinners on weekdays; hands often wet; follows recipes step by step; easily interrupted by children. | Touch-free control by hand or voice; one step at a time; Undo after an accidental command; timers she can check without looking. |
| **Mr Chan, 68, retired** | Older adult | Long-sighted (reads the tablet from 1–2 m away); some high-frequency hearing loss; less precise hand movement. | Text zoom 85–160 %; large 56 px targets with invisible padding; earcons kept between 260 and 660 Hz; every sound mirrored by a visual signal. |
| **Ka Yan, 25, low vision** | Visual impairment | Relies on speech output; needs to know what was understood. | Steps, ingredients and timer status read aloud (TTS); "Repeat"; spoken confirmation of recovery options. |
| **Jason, 29, cooking enthusiast** | Expert frequent user | Cooks several dishes in parallel; wants speed and many timers. | Direct voice commands ("Set timer for 5 minutes"), swipe navigation, several named timers with ±1 min controls, no forced confirmations except for risky actions. |
| **Hearing-impaired cook (secondary)** | Hearing impairment | Cannot rely on alarms or TTS. | Every sound has a visual twin: dashed recovery box, flashing finished timer, on-screen transcript ("Heard …"), progress text "Step 3 of 8". |

### 1.3 Shneiderman's three user types (Theories and Principles.pdf pp.32–35)

The lecture classifies users as novice or first-time users, knowledgeable intermittent users, and expert frequent users, and lists what each needs. We designed for all three at once:

| User type (lecture wording) | Lecture requirement | Our design response |
|---|---|---|
| **Novice or first-time users** (p.33) | Small vocabulary of familiar terms; restricted set of actions; informative feedback and constructive, specific error messages; tutorials. | A "Say" row on every screen lists only 4–6 commands for that screen (`js/voice_parser.js:37`, `js/voice_parser.js:41`); unrecognised speech produces a specific message plus 2–3 executable suggestions (`js/voice_parser.js:437`); guided walkthroughs exist in the demo panel. |
| **Knowledgeable intermittent users** (p.34) | Recognition rather than recall; orderly structure; meaningful messages; consistent sequence of actions. | Commands are always visible (recognition); a fixed 3-level structure; the same bottom bar shows feedback in the same place on every screen; the same command works by hand, voice or mouse. |
| **Expert frequent users** (p.35) | Rapid response; brief, non-distracting feedback; actions with few selections. | One-utterance commands with parameters ("Set timer for 5 minutes", "Add 1 minute"); swipes to change step; a one-hold "Start 5 min timer" chip on steps that have a time (`js/views/variant1_view.js:340`); feedback is a single line that disappears after 5 s (`js/app.js:30`). |

### 1.4 Perceptual, cognitive and physical diversity (Human_Factor.pdf pp.23–56)

* **Hearing and kitchen noise.** Sound is characterised by pitch, loudness and timbre (Human_Factor.pdf p.45). "The capability of hearing high frequency sound decreases as we age", although the "auditory system can attend to sounds over background noise (cocktail party effect)" (p.46). A kitchen fan produces exactly the broadband noise that masks soft, high tones. We therefore keep all earcons inside 260–660 Hz (`js/audio_feedback.js:16`, `js/audio_feedback.js:17`; the design reason is written at `js/audio_feedback.js:4`) and never use sound as the only signal.
* **Users with hearing impairments.** The lecture prescribes "conversions of tones to visual signals" (Human_Factor.pdf p.54). Every earcon has a visual equivalent: the confirm line with a 5-second countdown bar, the dashed recovery box, the flashing finished timer row and the "Heard …" transcript in the status bar.
* **Users with visual impairments.** The lecture prescribes "text-to-speech conversion" (p.54). Step text, ingredients for the step, timer status and recovery questions are spoken aloud (`js/voice_engine.js:334`) from a pre-synthesised static neural voice pack (`assets/tts/manifest.json`) for zero-latency playback, falling back to the local demo server for dynamic timer readouts or to the browser's SpeechSynthesis when offline (§5.3).
* **Users with mobility impairments.** The lecture prescribes "speech recognition" (p.54). Every function is reachable by voice, so a user who cannot perform a fist or a fast swipe is not excluded.
* **Elderly users.** "Larger fonts, higher display contrasts, easier-to-use pointing devices, louder audio tones" (p.56). We provide a five-level text size (`js/state.js:14`), dark ink #1F1A17 on paper #FAF6F0 (`css/variant-1-v3.css:10`, `css/variant-1-v3.css:18`), a 56 px minimum target (`css/base.css:19`) plus 12 px of invisible padding (`js/pointer.js:19`), and dwell selection that needs no precise click.
* **Colour blindness.** "8% males and 0.5% females are color blind" (Human_Factor.pdf p.29). Difficulty is shown with dots and a word, never colour alone: ●○○ Easy, ●●○ Medium, ●●● Hard (`js/recipes.js:14`–`js/recipes.js:16`, rationale at `js/views/variant1_view.js:6`). Disabled and risky states use dashed borders (`css/base.css:157`), not just a colour change.
* **Cultural and international diversity.** The lecture asks designers to address internationalisation (p.53). The app ships an English / Traditional Chinese interface; speech commands are English only in this version (see §6).

### 1.5 Environment and task constraints

| Constraint | Consequence for the design |
|---|---|
| Hands wet, oily or holding utensils | No touch required: hand cursor (dwell), swipe, pinch, or voice. |
| Device 1–2 m away on a counter, landscape tablet or laptop | Large step text with zoom; a few large targets per screen; no small icons without labels. |
| Noise (fan, frying, tap) | Voice is backed up by gestures and by visual feedback; the "Heard …" chip shows what the recogniser received. |
| Attention split between pan and screen | One step per screen; speech output; eyes-free timer check. |
| Lighting changes, steam, partial hand occlusion | Camera recognition can fail: every gesture has a voice and a mouse/touch alternative, and every recognised command can be undone. |
| Several things cooking at once | Several named timers that can each be adjusted, paused, checked and cancelled. |

---

## 2. Description of the final structure of your interface and the relationships between the individual interface screens

### 2.1 Three levels, one task path

The interface has exactly three primary screens (`js/state.js:13`) plus a completion state:

```
Level 1  HOME ──(open recipe)──► Level 2  RECIPE OVERVIEW ──(start cooking)──► Level 3  FOCUS (cooking)
  8 recipes, 4×2 grid              ingredients + all steps                         one step at a time
  search · filters · Saved         Save · Read all ingredients                     ├─ Ingredients drawer  (modeless, left)
  ◄──(back / swipe right)──        ◄────────────── Exit only ──────────────────    ├─ Timers panel        (modeless, right)
                                                                                    ├─ Recovery / Undo bar (bottom)
                                                                                    └─ CLOSURE "Recipe complete" (after the last step)
```

This follows the lecture guideline "use four to eight items per menu" and "limit menu trees to three levels", with breadth preferred over depth (Guidelines.pdf pp.9–10). Home shows 8 recipes at once, with 5 filter pills (All / Easy / Medium / Hard / Saved; `js/views/variant1_view.js:5`), so a user reaches any recipe in one selection.

### 2.2 The "Swipe Right" contract (fixing a collision found in earlier drafts)

An earlier description used "swipe right" for two different meanings in the cooking screen: "previous step" and "go back to the overview". A single gesture that sometimes moves one step and sometimes throws the user out of cooking mode breaks consistency (Shneiderman principle 1, Theories and Principles.pdf p.31) and causes a surprising system action (principle 7, p.41). V4 fixes the meaning:

| Screen | Swipe left / "Next step" | Swipe right / "Go back" | Leaving the screen |
|---|---|---|---|
| Home | hint only | hint only | — |
| Overview | hint ("Swipe right to go back, or say Start cooking") | **Home** (`js/state.js:249`) | "Back", Back button |
| Focus, step 2…n | next step | **previous step** (`js/state.js:247`; spoken "Go back" too, `js/state.js:235`) | **only Exit** (`js/state.js:204`) |
| Focus, step 1 | next step | stays on step 1 with the hint "Already at step 1 — say "Exit" to return to overview" (`js/state.js:229`) | only Exit |
| Closure | — | back to the last step | Exit / "Back to overview" |

The Prev button on step 1 is shown disabled but not hidden (`js/views/variant1_view.js:362`) so the layout does not jump (Guidelines.pdf p.22).

### 2.3 Modeless sub-states inside Focus

The Ingredients drawer (left) and the Timers panel (right) are **modeless secondary windows**: the step card stays visible and every step command keeps working while they are open. The lecture recommends modeless secondary windows "for frequent and on-going tasks" and modal ones only for "critical tasks that require completion before continuing" (Guidelines.pdf pp.31–32). Following that rule, the only modal-like prompt in the app is the confirmation for the high-risk "Cancel all timers" with two or more active timers (`js/state.js:387`).

### 2.4 Screen-transition × modality matrix

All four input channels drive the same reducer actions, so each transition has the same result whichever modality is used. Mouse and touch go through one delegated click handler (`js/app.js:309`); hand hover-and-dwell activates the same `[data-gesture]` targets (`js/pointer.js:122`); swipes and pinches are translated in `js/app.js:281` and `js/app.js:283`.

| Transition | Hand gesture | Voice (examples) | Mouse / touch | Keyboard (presenter) |
|---|---|---|---|---|
| Home → Overview | point at a card and dwell 0.8 s (`js/views/variant1_view.js:167`) | "Open fried rice"; "Open egg" → pick one (`js/voice_parser.js:300`) | click card | — |
| Home filter / Saved | dwell 0.8 s on a pill (`js/views/variant1_view.js:160`) | "Easy recipes" (`js/voice_parser.js:276`), "Saved recipes" (`js/voice_parser.js:271`) | click pill | — |
| Home search | — | "Search curry" (`js/voice_parser.js:281`) | type in the search box (`js/views/variant1_view.js:183`) | typing |
| Overview → Home | swipe right | "Back", "Go home" (`js/voice_parser.js:515`) | Back button | ← (`js/demo_controls.js:232`) |
| Overview → Focus | dwell 0.8 s on "Start cooking" | "Start cooking" (`js/voice_parser.js:310`) | click | — |
| Focus: next step | swipe left, or dwell Next (`js/views/variant1_view.js:369`) | "Next step" (`js/voice_parser.js:338`) | click Next | → (`js/demo_controls.js:231`) |
| Focus: previous step | swipe right, or dwell Prev | "Go back", "Previous step" (`js/voice_parser.js:339`) | click Prev | ← |
| Focus → Overview | dwell Exit only (`js/views/variant1_view.js:267`) | "Exit" (`js/voice_parser.js:320`) | click Exit | — |
| Focus: text size | pinch and move up/down (`js/app.js:283`); dwell A−/A+ | "Bigger", "Smaller" (`js/voice_parser.js:251`, `js/voice_parser.js:253`) | click A−/A+ | — |
| Ingredients drawer | dwell 0.6 s on Ingredients (`js/views/variant1_view.js:268`) | "Ingredients", "Close ingredients" (`js/voice_parser.js:335`) | click | — |
| Timers panel | dwell 0.8 s on Timers | "Open timers" (`js/voice_parser.js:420`) | click | — |
| Last step → Closure | dwell Finish | "Next step" | click | → |
| Recovery option | dwell an option | "first", "second", a label, "Confirm", "No" (`js/voice_parser.js:385`, `js/voice_parser.js:381`) | click | — |
| Undo last command | dwell the Undo button | "Undo", "Cancel that", "Wrong command" (`js/voice_parser.js:394`) | click | — |

Presenter keys `D` (developer panel) and `C` (clean recording mode) are in `js/demo_controls.js:228` and `js/demo_controls.js:229`.

---

## 3. Presentation of the layout of the important interface screens and their associated features in the form of screenshots

Screenshots are from tag `V4`, except Figures 1, 2, 3 and 11, which were re-captured at tag `V6` to show the real dish photographs. All are 1280×800, English UI, taken in headless Chrome with the camera and microphone off (`?camera=0&voice=0`), so the picture-in-picture area shows "Camera preview" and the status bar shows "Camera: off". Inputs were simulated hand grabs/dwells and typed voice transcripts. Real webcam and microphone behaviour must still be checked by a person (see the checklist in `HANDOFF.md`).

### 3.1 Home (Level 1)

![Home](../screenshots/v4/01_home.png)
*Figure 1 — Home. Title, search box with the spoken alternative ("or say Search curry"), Mic button, five filter pills, count "8 of 8", eight recipe cards in a 4×2 grid (dish photograph, name, minutes, difficulty dots + word), "Say" row with six commands and the gesture hint "Point at a card, hold or grab", status bar (Camera / Mic / Heard / Voice).*

![Home filtered to Easy](../screenshots/v4/02_home_filter_easy.png)
*Figure 2 — Home after "Easy recipes": three cards remain; the active pill is filled dark ink (state shown by fill + `aria-pressed`, not colour alone).*

**Dish photography (tag `V6`).** Earlier builds showed flat SVG drawings of each dish. Every recipe now has a real photograph, `assets/dishes/<recipe id>.jpg` (960×600 JPEG, relative path, `js/recipes.js:71`), shown on the Home cards and in the Overview panel by one renderer (`js/views/variant1_view.js:32`). The photo fills the existing rounded frame and is cropped, never stretched (`object-fit: cover`, `css/variant-1-v3.css:165`); its `alt` text is the dish name in the current UI language. If a photo cannot load, a JavaScript error listener (`js/views/variant1_view.js:49`) swaps in the recipe's inline SVG drawing (`js/views/variant1_view.js:44`), so a card never shows a broken image. A unit test checks that every recipe has a photo file named after its id and still has its SVG (`tests/state.test.mjs:34`).

### 3.2 Recipe Overview (Level 2)

![Overview](../screenshots/v4/03_overview.png)
*Figure 3 — Overview. Two balanced columns: the dish photograph above the ingredients with quantities (dotted leaders) and "Read all ingredients"; the numbered list of all steps; Back, Save and the primary "Start cooking" button.*

### 3.3 Focus (Level 3), text size and Closure

![Focus](../screenshots/v4/04_focus_clean.png)
*Figure 4 — Focus, step 3 of 8. Top bar: Exit · Ingredients · progress "Step 3 of 8" · Timers. One step card with left-aligned text; the duration "5 minutes" is emphasised (bold, terracotta, underlined; `js/views/variant1_view.js:67`); "Ingredients for this step" tags; a one-grab "Start 5 min timer" chip; step dots; controls Prev · Repeat · Mute · A− 100 % A+ · Next; one-row "Say" cues.*

![Font zoom](../screenshots/v4/05_focus_font_zoom.png)
*Figure 5 — Text zoomed for reading at a distance (five levels, 85–160 %, `js/state.js:14`). At the limit, A+ is shown disabled-not-hidden.*

![Closure](../screenshots/v4/12_focus_closure.png)
*Figure 12 — Closure after the last step: "Recipe complete", Last step / Back to overview, and only four closure cues (Exit / Go back / Repeat / Undo, `js/voice_parser.js:41`). This is Shneiderman's "design dialogs to yield closure" (Theories and Principles.pdf p.37).*

### 3.4 Accessing ingredient details while following a cooking step (Prof. Wong comment 1)

![Ingredients drawer](../screenshots/v4/06_focus_ingredients_drawer.png)
*Figure 6 — The Ingredients drawer open beside step 3. Items needed for this step are highlighted; the step card remains visible and controllable.*

Three levels of ingredient detail are available without leaving the step:

1. **Always on the card (zero actions).** The step card footer lists "Ingredients for this step" with quantities (e.g. "Cooked rice 2 bowls").
2. **Full list on demand (one action, modeless).** The Ingredients button sits permanently in the top bar. Holding the hand cursor on it for **0.6 s** (shorter than the normal 0.8 s, because it is a frequent, harmless action; `js/views/variant1_view.js:268`, default at `js/pointer.js:122`) or saying "Ingredients" opens a drawer from the left. The drawer highlights the items this step needs (`js/views/variant1_view.js:289`) and the step stays readable beside it. "Close" or "Close ingredients" hides it again.
3. **Eyes-free (voice/TTS).** "Read ingredients" — a button in the drawer (`js/views/variant1_view.js:295`) or the spoken command (`js/voice_parser.js:424`) — reads only this step's ingredients with quantities (`js/state.js:467`). On the Overview the same command reads the whole list (`js/views/variant1_view.js:233`).

The lecture's QuickTime case study warns that hiding controls in a drawer is a problem when "users may prefer some of the controls … to be always available" (Introduction to Multimodal Interface Design.pdf p.19). We therefore keep the drawer's *trigger* always visible and keep this step's ingredients on the card itself.

### 3.5 Interacting with timers while following a cooking step (Prof. Wong comment 1)

![Timers panel](../screenshots/v4/07_focus_timers_panel.png)
*Figure 7 — The modeless Timers panel beside step 3 with two timers: "3 min timer" (02:53) and "Fried Rice · Step 3" (04:50). New 1/3/5 min buttons; per-timer +1 min, −1 min, Pause, Check, Cancel; dashed "Cancel all timers"; the top-bar Timers zone shows the nearest timer and "×2".*

| Timer task | Hand | Voice | Feedback |
|---|---|---|---|
| Start | dwell "Start 5 min timer" on the step card (`js/views/variant1_view.js:340`) or New 1/3/5 min (`js/views/recovery_ui.js:131`) | "Set timer for 5 minutes" (`js/voice_parser.js:354`); "Set timer" alone uses the step's suggested time | earcon + "✓ …" line + Undo |
| Add / remove time | +1 min / −1 min on the row (`js/views/recovery_ui.js:116`, `js/views/recovery_ui.js:117`) | "Add 1 minute" / "Take off 1 minute" (`js/voice_parser.js:408`, `js/voice_parser.js:414`) | never below 10 s (`js/state.js:418`, `js/state.js:20`) |
| Pause / resume | Pause ⇄ Resume (`js/views/recovery_ui.js:118`) | "Pause timer" / "Resume timer" (`js/voice_parser.js:323`, `js/voice_parser.js:324`) | row turns dashed + "Paused" |
| Check without looking | Check on one row (speaks that timer only, `js/views/recovery_ui.js:119`) | "Check timer" / "How much time is left" (`js/voice_parser.js:418`) | spoken "4 minutes 50 seconds left on …" (`js/state.js:448`) |
| Cancel one / all | Cancel (`js/views/recovery_ui.js:120`); "Cancel all timers" appears only with ≥ 2 live timers (`js/views/variant1_view.js:307`) | "Cancel all timers" (`js/voice_parser.js:402`) → confirm when ≥ 2 active | confirm box with Confirm cancel / Keep timers (`js/state.js:395`, `js/state.js:396`) |
| Timer finishes | row flashes; Dismiss (`js/views/recovery_ui.js:115`) | — | two-tone earcon + spoken "Timer finished for …" (`js/state.js:338`, `js/state.js:339`) |

Timers keep running on every screen (a periodic tick, `js/app.js:435`), and the list never needs scrolling: it pages with ‹ 1 / 2 › when more timers exist than fit (`js/views/timer_pager.js:42`; "a hand cursor cannot scroll", `js/views/variant1_view.js:306`).

### 3.6 Recovery from unrecognised and incorrectly interpreted commands (Prof. Wong comment 2)

Prof. Wong asked how users recover *beyond* audio-visual confirmation. The lecture notes that recognition-based interfaces need "feedback facilities … due to recognition error" (Introduction to Multimodal Interface Design.pdf p.50). We distinguish two failure types and add a third layer for risky commands.

![Unrecognised](../screenshots/v4/09_focus_recovery_unrecognised.png)
*Figure 9 — Layer 1, unrecognised command. The recogniser heard "timmy". The dashed recovery box states what was heard and why it failed ("Heard "timmy" · Not understood"), asks "Did you mean…?", and offers three executable commands chosen from the words heard (timer-like → "Set timer for 5 minutes", "Check timer", "Add 1 minute"; `js/voice_parser.js:451`–`js/voice_parser.js:454`) plus Cancel. Options can be chosen by dwell, saying the label, or saying "first/second/third".*

![Undo bar](../screenshots/v4/08_focus_undo_bar.png)
*Figure 8 — Layer 2, a command that was recognised but was not what the user meant (here an accidental "next step"). The bottom bar shows "✓ Step 4 of 8" with a black "Undo: Next step" button and a 5-second countdown bar (`js/app.js:30`, `js/views/recovery_ui.js:55`).*

![Confirm](../screenshots/v4/10_focus_confirm_cancel_timers.png)
*Figure 10 — Layer 3, prevention for a high-risk command: "Cancel all 2 active timers?" with Confirm cancel / Keep timers (`js/state.js:387`).*

![Open egg](../screenshots/v4/11_home_disambiguate_open_egg.png)
*Figure 11 — Ambiguity is treated as a question, not a guess: "open egg" matches three dishes, so the app asks the user to pick one (`js/state.js:609`).*

| Layer | Failure | What the user sees / hears | How to recover | Source |
|---|---|---|---|---|
| 1 | **Unrecognised** (no command matched) | error earcon; dashed box: Heard "…", the reason, "Did you mean…?" with 2–3 commands; nothing changes | dwell/say an option, or Cancel / "No" | `js/voice_parser.js:363`, `js/voice_parser.js:437`, `js/views/recovery_ui.js:73` |
| 1b | **Ambiguous** ("open egg") | "Multiple dishes match …" + up to three dishes | pick one, or "No" | `js/voice_parser.js:300`, `js/state.js:609` |
| 2 | **Incorrectly interpreted** (valid command, wrong intent: accidental swipe, misheard "next", wrong filter) | ✓ line + **Undo: <what happened>** for 5 s | "Undo", "Cancel that", "Wrong command", or dwell Undo — works at any time, not only within the 5 s | `js/voice_parser.js:394`, `js/state.js:574` |
| 3 | **High-risk** (cancel ≥ 2 timers) | confirm box + spoken question | "Confirm" / "No" | `js/state.js:387` |
| 0 | **Boundary** (swipe right on step 1) | hint, no change | "Exit" if leaving was intended | `js/state.js:229` |

**What Undo restores.** Undo is one level deep (`js/state.js:57`). It restores the screen, recipe, search, filter, saved list, step, completion state, drawer and panel state and text size (`js/state.js:530`, `js/state.js:574`), and says "Undone. Back to step n." (`js/state.js:604`). Timers are restored only when the undone command changed them — undoing "Next step" must not rewind a running timer — and a restored running timer continues from the time it showed at the mistaken command (`js/state.js:597`). 28 action types are undoable (`js/state.js:22`).

---

## 4. A detailed justification of your design based on the theories, principles and guidelines of interface design

### 4.1 Shneiderman's Eight Principles of Interface Design (Theories and Principles.pdf pp.31–42)

| # | Principle (lecture wording) | Where it appears in V4 |
|---|---|---|
| 1 | **Aim for consistency** (p.31) — similar command sequences, consistent terminology and layout | The same command name on buttons, cheat sheet and voice ("Next", "Repeat", "Undo"); one bottom bar for all feedback; the Swipe-Right contract (§2.2); same top-bar layout on every Focus step. |
| 2 | **Cater to universal usability** (p.32) — recognise the needs of novice, intermittent and expert users | Three input channels; text zoom; TTS; visual twins for sounds; §1.3 table. |
| 3 | **Offer informative feedback** (p.36) — modest feedback for minor actions, substantial for major ones | Minor: a 60 ms "nav" tone and a one-line ✓ message; major: spoken step text, a timer alarm with speech and flashing; recovery box for failures. |
| 4 | **Design dialogs to yield closure** (p.37) — beginning, middle, end | Home → Overview → Focus steps "Step n of 8" with dots → "Recipe complete" closure screen (`js/views/variant1_view.js:375`, `js/state.js:212`). |
| 5 | **Offer error prevention and simple error handling** (p.38) — prevent serious errors; constructive, specific recovery instructions | Exit is the only way out of Focus; confirmation for "Cancel all timers"; disambiguation for "open egg"; "Did you mean…?" options instead of a generic error. |
| 6 | **Permit easy reversal of actions** (p.40) — errors can be undone; encourage exploration | One-level Undo for 28 action types, by voice, hand or mouse (§3.6). |
| 7 | **Allow users to be in control** (p.41) — avoid surprising system actions | The app never guesses an ambiguous command; swipe right on step 1 does not leave Focus; TTS can be stopped or muted at any time. |
| 8 | **Reduce short-term memory load** (p.42) — simple displays, online help | One step per screen; the commands for the current screen are always printed; quantities are repeated on the step card. |

### 4.2 Goals of user interface design as measurable targets (Human_Factor.pdf pp.7–9)

The lecture lists five measurable goals. We state them as **proposed acceptance targets** for the evaluation in §6. **None has been measured with real users yet.**

| Goal | Proposed measure for our interface |
|---|---|
| Time to learn | A first-time user finishes "open a recipe, start cooking, set a 5-minute timer" using only the on-screen cues. |
| Speed of performance | Time from intention to effect for Next step by swipe vs voice. |
| Rate of errors | Unrecognised and wrong-intent commands per recipe; how many are recovered with the recovery box or Undo. |
| Retention over time | The same tasks one week later without the cheat sheet. |
| Subjective satisfaction | A short questionnaire after cooking (Human_Factor.pdf p.15 lists questionnaires and interviews). |

### 4.3 Perception: Gestalt, colour, size and eye movement (Human_Factor.pdf pp.29–44)

* **Proximity** (p.32): each timer's five controls sit directly under its name and clock inside one bordered row, so they read as belonging to that timer.
* **Similarity** (p.34): all recipe cards share one size and structure; all difficulty badges share one form (dots + word).
* **Surroundedness** (p.40) and **common fate** (p.38): the drawer and timer panel are bordered regions that slide in as one unit, separate from the step card.
* **Stimulus intensity** (p.41): the duration in a step ("5 minutes") is the only bold, coloured, underlined phrase, because it is the information users act on.
* **Size for hierarchy** (p.42): step text is the largest text on the Focus screen; labels such as "STEP 3" are small capitals above it.
* **Colour blindness** (p.29): see §1.4 — dots + word badges, dashed borders, filled vs outlined pills.
* **Eye movement** (p.44): "Centered text is very difficult to read, since we need to consciously adjust our gaze to find the actual starting position of the next line." Our design-report wireframe A3 centred the two-line step text (`05_Project_Design_Report/figures/draw_wireframes_v2.py` line 175, `ha="center"`). V4 left-aligns multi-line step text (`css/variant-1-v3.css:253`) and balances the space above and below it.

### 4.4 Memory: recognition over recall (Human_Factor.pdf pp.49–52; Guidelines.pdf p.2)

"We recognize things much better than being able to recall things" (Human_Factor.pdf p.52), and menus "emphasize recognition over recall" (Guidelines.pdf p.2). Voice interfaces normally depend on recall, so we print the voice commands that are valid on the current screen in the "Say" row and list possible commands in every recovery box. Recipe cards and the Overview use a real photograph of each dish as well as its name ("better at remembering images than words", p.52), so a cook can pick a dish by what it looks like before reading the label.

### 4.5 Accommodating disabilities and elderly users (Human_Factor.pdf pp.54–56)

Mapped in §1.4: TTS for visual impairments, visual signals for hearing impairments, speech recognition for mobility impairments, larger fonts, higher contrast, easier pointing and low-frequency, clearly audible tones for elderly users.

### 4.6 Task analysis: Object–Action Interface model and action frequency (Theories and Principles.pdf pp.1, 6–7)

* **OAI mapping** (p.1): task objects (recipe, step, ingredient, timer) map to interface objects (card, step card, drawer list item, timer row); task actions (open, follow, check, adjust) map to interface actions (grab card, swipe, dwell on Ingredients, grab +1 min).
* **Atomic actions** (p.6): one command = one meaningful kitchen action ("Add 1 minute"), not too small (no "move cursor to…") and not too large (no single "cook recipe").
* **Design by action frequency** (p.7): "frequent actions … by single special keys". In a touchless interface the equivalent of a single key is one gesture or one short phrase: next/previous step = one swipe; ingredients = 0.6 s dwell; Undo = one word. Less frequent actions (filters, save, search) need a selection; rare and risky ones (cancel all timers) need a confirmation.

### 4.7 Norman's stages of action and the two gulfs (Theories and Principles.pdf pp.27–30; NUI pdf p.1)

* **Gulf of execution** ("mismatch between users' intentions and allowable actions", p.30): gestures reuse existing skills — pointing, grabbing, swiping a page (Natural User Interface - Input and Output Devices.pdf pp.1–4) — and the "Say" row shows which phrases are allowed. Voice accepts many phrasings of the same intent (e.g. "Next", "Next step", "Done", "What's next", `js/voice_parser.js:338`).
* **Gulf of evaluation** ("the error message … does not clearly describe what went wrong", p.30): the recovery box shows exactly what was heard and why it failed; the status bar shows "Heard: …"; the ✓ line names the result ("Step 4 of 8", "Added 1 min to …").

### 4.8 Pointing: Fitts' law and control–display ratio (Guidelines.pdf pp.44–47; NUI pdf pp.5–8)

* **Fitts' law** (p.46: *t = a + b log2(D/S + 1)*; p.45: "increase the area of the hot zone"): the hand cursor is less precise than a mouse, so every target is at least 56 px (`css/base.css:19`) and has 12 px of invisible padding, with the nearest centre winning (`js/pointer.js:19`). The most frequent target (Next) is the widest button.
* **Absolute vs relative, direct vs indirect** (NUI pdf pp.5–6): the camera cursor is an *absolute, indirect* device — the palm position maps to a screen position.
* **Control–display ratio** (NUI pdf pp.7–8: "a high control-display ratio allows greater precision. A low ratio allows more rapid operation and takes less space"): only the central part of the camera image (x 15–85 %, y 15–75 %) maps to the whole screen (`js/gesture_core.js:35`), so the user reaches the screen corners with small arm movements. Jitter is reduced with exponential smoothing, α = 0.35 (`js/gesture_core.js:34`, `js/gesture_core.js:201`). The cursor follows the palm centre rather than a fingertip, so relaxed hand posture stays steady while hovering to dwell-select (`js/gesture_core.js:285`, `js/pointer.js:122`).

### 4.9 Menu structure: Hick's law and depth vs breadth (Guidelines.pdf pp.7–12)

Hick's law (p.11, *t = k log2(N + 1)*) says choice time grows with the number of options; the total traversal time grows with the number of levels (p.12). With 8 recipes and 3 levels, Home shows 8 choices (inside the 4–8 guideline, p.9), the Overview has four actions (Back, Save, Read all ingredients, Start cooking) and Focus has one fixed row of six step controls plus three top-bar buttons. Filters cut the 8 cards to 2–3 without adding a level. Breadth was preferred over depth (p.10): no category sub-menus.

### 4.10 Secondary windows and message boxes (Guidelines.pdf pp.29–40)

* **Modeless secondary windows** (pp.29–32) for the frequent, on-going tasks of checking ingredients and managing timers (§2.3).
* **Modal confirmation** only for the critical, irreversible "cancel all timers" (p.31), using the dialog-box convention of a positive and a cancel option placed together (pp.35–36).
* **Message boxes** (p.40): "Messages should be as specific as possible. Instead of just stating the problem, a message box should also describe its possible cause and offer solutions." The recovery box does exactly this: the problem (not understood), its cause (what was heard) and solutions (2–3 executable commands).

### 4.11 Interface stability: disable, do not remove (Guidelines.pdf p.22)

"Disable a menu item rather than remove it to provide more stability in the interface." Prev on step 1, A+ at 160 %, A− at 85 %, Repeat while muted and Undo when there is nothing to undo stay in place with `aria-disabled="true"` and a dashed border (`css/base.css:155`, `js/views/variant1_view.js:362`, `js/views/recovery_ui.js:43`). They still respond with an explanation, so a hand cursor that lands on them is not ignored silently.

### 4.12 Progress indicators and feedback for controls (Guidelines.pdf pp.44, 71)

"Feedback should be provided to users when these controls are activated" (p.44). The hand cursor shows a filling ring while dwelling (`js/pointer.js:86`); every timer row has a progress bar that fills left to right like the lecture's progress indicator (p.71); "Step n of N" plus step dots show progress through the recipe; the Undo bar shows a 5-second countdown bar.

### 4.13 Natural user interfaces: camera vs glove, recognition errors (NUI pdf pp.20–26; Introduction pdf pp.46–50)

The lecture compares data gloves (accurate, but uncomfortable, hard to fit different hand sizes and expensive; NUI pdf p.21), pinch gloves (accurate for pinches but rough for joint angles; p.23) and camera-based tracking (pp.25–26). A cook cannot wear a glove in a wet kitchen, so we chose the camera approach with ml5.js handPose (Handpose.pdf pp.2–5; `js/gesture_engine.js:224`, `js/gesture_engine.js:311`). We reproduce the pinch-glove idea in software: thumb and index tips touching, then moving the hand up or down, changes the text size (`js/gesture_core.js:49`, `js/gesture_core.js:52`, `js/gesture_core.js:255`). Because camera and speech recognition make errors, the lecture states that recognition-based interfaces need "feedback facilities … due to recognition error" (Introduction pdf p.50); §3.6 is our answer.

### 4.14 What changed from the design report and why (evolution)

| Stage | Artefact | Key decision |
|---|---|---|
| Design report (6 Nov) | Wireframes A1–A4 (Design A, card-centric Focus Mode) vs B1–B2 (split screen) | Design A chosen: hierarchical Home → Overview → Focus with swipe between step cards. |
| Round 1 (tags `V1`, `V2`, `V2.1`) | Working prototype of Design A, then three structural variants; real-webcam feedback fixed in `V2.1` (single mirror, pinch-and-move zoom, palm cursor) | Gestures made robust; voice grammar and TTS working. |
| Round 2 (tag `V3`) | Three warm-palette options: Warm Classic Drawer, Warm Difficulty Workbench, Warm Kitchen Dock; difficulty, ingredients, timers, recovery + Undo | Teammates voted for **Warm Classic Drawer**. |
| Locked (tag `V4`) | Single app; cleaner Focus page (one-row cues, left-aligned balanced text, duration emphasis, Repeat + Mute) | Final design described in this report. |
| Dish photos (tag `V6`) | Real dish photographs replace the flat SVG drawings on Home and Overview; the SVG stays as an automatic fallback | Dishes are recognisable at a glance from across the kitchen; no broken image if a file is missing. |
| Real-webcam calibration & grab retirement (tags `V7`, `V8`) | Live webcam trials showed frontal 2D foreshortening broke index-reach pinch, 280 ms swipe window was too tight at 15 FPS, and closing a fist caused wrist dip + fingertip self-occlusion | Replaced closed-fist grab with snappy **Hover-and-Dwell (0.8 s / 0.6 s Ingredients)** + Voice (closed fist kept solely as an anti-false-trigger guard); upgraded frontal pinch via non-pinch finger curl (`otherFingersCurl`) and 420 ms wind-up-tolerant swipes. |
| Search priority & phonetic ASR recovery (tag `V9`) | Live microphone trials showed an active difficulty/saved filter hid search results (e.g. searching "curry" under Easy) and accent/homophone slips ("heart recipes") missed keyword-only suggestions | Made Search always take #1 priority across all 8 recipes (resetting the filter pill cleanly), and added a phonetic skeleton + Levenshtein ranker to "Did you mean…?" so near-homophones surface the intended command first. |
| Natural neural TTS (tag `V10`) | The browser's default SpeechSynthesis voice (e.g. Microsoft David) sounded robotic, which works against the "text-to-speech conversion" accommodation for low-vision users (§1.4) | Steps are now read by a three-tier pipeline: Doubao-Seed-TTS-3.0 (only with a Volcengine key in the git-ignored `.env`) → edge-tts neural voices (Ava, Cantonese HiuMaan) through the optional local `tools/demo_server.py` → the most natural installed browser voice; a failure falls through to the next tier for that sentence, and a newer step cancels the old request so speech never overlaps. |

---

## 5. Description of the alternative modality of interaction that you have implemented in your design

### 5.1 Architecture

The prototype is a client-side web app (`index.html`). The only server code is the optional local demo server `tools/demo_server.py` (V10), which serves the files and synthesises speech; without it (GitHub Pages) the app is unchanged except that the browser voice reads aloud. All inputs become the same actions for one pure reducer (`js/state.js`), so the behaviour is identical for every modality and is unit-tested (85 tests, `node --test`; 17 Python tests for the demo server).

```
webcam ─► ml5 handPose (21 keypoints) ─► gesture_core: mirror, C-D region, EMA, swipe / pinch ───────┐
                                         pointer: hit-test + hover-dwell (0.8 s / 0.6 s) ────────────┤
microphone ─► Web Speech API (en-US, continuous) ─► voice_parser: grammar + suggestions ─────────────┼─► reduce(state, action) ─► view render
mouse / touch / keys ─► one delegated click handler; ←/→ simulate swipes ────────────────────────────┘          │
                                                                    effects ◄───────────────────────────────────┘
                                          earcons (Web Audio, 260–660 Hz) · 3-tier TTS (§5.3) · localStorage (Saved)
```

Libraries: p5.js 1.11.13 and ml5.js 1.4.0 are vendored (`vendor/VERSIONS.txt`); the handPose model weights are downloaded by ml5 at run time.

### 5.2 Gesture vocabulary

| Gesture | Recognition rule (V8 real-webcam calibrated defaults) | Meaning | Source |
|---|---|---|---|
| **Hand cursor** | palm centre, mirrored once; active region x 0.15–0.85, y 0.15–0.75 of the camera image; EMA α = 0.35 | point | `js/gesture_core.js:173`, `js/gesture_core.js:35`, `js/gesture_core.js:34` |
| **Hover & Dwell** (replaces closed-fist grab) | cursor rests on a target 0.8 s (Ingredients hot zone 0.6 s) with a filling orange ring + Midas-touch lock guard; paused while swiping or pinching | select hands-free | `js/gesture_core.js:285`, `js/pointer.js:122` |
| **Swipe left / right** | palm moves > 0.18 of the width within 420 ms from the window extremum (absorbing natural wind-up), mostly horizontal (`|dx| > 1.5 |dy|`); 900 ms cooldown; closed fist guarded (`< 0.78`) | next / previous step; right on Overview = Home | `js/gesture_core.js:43`–`js/gesture_core.js:46`, `js/gesture_core.js:39`, `js/gesture_core.js:227` |
| **Pinch-and-move** | thumb and index tips together (< 0.45 palm size) for 90 ms while other fingers stay open (handles frontal 2D foreshortening), then move hand up/down 4.5 % of image height per step (green lock ring) | text bigger / smaller (Focus) | `js/gesture_core.js:49`, `js/gesture_core.js:52`, `js/gesture_core.js:255`, `js/app.js:283` |

One hand is tracked (`maxHands: 1`, `js/gesture_engine.js:224`). Dwell, swipe and pinch exclude each other, and a closed fist is explicitly ignored as a guard so casual hand movements while holding utensils never misfire.

### 5.3 Voice grammar (Web Speech API, en-US, continuous, auto-restart)

The recogniser runs continuously with interim results (`js/voice_engine.js:132`, `js/voice_engine.js:133`) and restarts itself 300 ms after the browser stops it (`js/voice_engine.js:14`, `js/voice_engine.js:197`). Each final transcript is parsed with the current screen as context, so the same word can mean the right thing on each screen.

| Intent | Example phrases (others accepted) | Action | Source |
|---|---|---|---|
| Next / previous step | "Next step", "Done", "What's next" / "Go back", "Previous step" | NEXT_STEP / PREV_STEP | `js/voice_parser.js:338`, `js/voice_parser.js:339` |
| Leave cooking | "Exit", "Back to overview" | EXIT_FOCUS | `js/voice_parser.js:320` |
| Speech output | "Repeat", "Read it again" · "Mute" / "Unmute" | TTS_REPEAT · TTS_MUTE_TOGGLE | `js/voice_parser.js:263`, `js/voice_parser.js:260` |
| Text size | "Bigger", "Zoom in" / "Smaller" | FONT_UP / FONT_DOWN | `js/voice_parser.js:251`, `js/voice_parser.js:253` |
| Ingredients | "Ingredients", "What do I need" / "Read ingredients" | OPEN_INGREDIENTS / READ_INGREDIENTS | `js/voice_parser.js:335`, `js/voice_parser.js:424` |
| Timers | "Set timer for 5 minutes", "Add 1 minute", "Pause timer", "Resume timer", "Check timer", "Open timers", "Cancel all timers" | TIMER_* | `js/voice_parser.js:354`, `js/voice_parser.js:408`, `js/voice_parser.js:323`, `js/voice_parser.js:324`, `js/voice_parser.js:418`, `js/voice_parser.js:420`, `js/voice_parser.js:402` |
| Home | "Open fried rice", "Search curry", "Easy recipes", "Saved recipes" | OPEN_RECIPE / SEARCH / SET_FILTER | `js/voice_parser.js:300`, `js/voice_parser.js:281`, `js/voice_parser.js:276`, `js/voice_parser.js:271` |
| Overview | "Save", "Start cooking", "Go home" | SAVE / START_COOKING / GO_HOME | `js/voice_parser.js:308`, `js/voice_parser.js:310`, `js/voice_parser.js:515` |
| Recovery | "Undo", "Cancel that", "Wrong command" · "Confirm", "Yes" · "No", "Keep timers" · "first", "second" | UNDO · CONFIRM_RECOVERY · DISMISS_RECOVERY | `js/voice_parser.js:394`, `js/voice_parser.js:379`, `js/voice_parser.js:381`, `js/voice_parser.js:385` |

Output modalities: steps, ingredients, timer status and questions are read aloud by a four-tier text-to-speech pipeline (`js/voice_engine.js:334`): (0) a pre-synthesised static neural voice pack (`assets/tts/manifest.json`, generated by `tools/build_tts_pack.py` with `en-US-EmmaMultilingualNeural` for English and `zh-HK-HiuGaaiNeural` for Hong Kong Cantonese) played directly via `<audio>` with native `playbackRate` for instant zero-latency playback both locally and on GitHub Pages; (1–2) `tools/demo_server.py` for dynamic utterances such as live remaining-time readouts (optional Doubao-Seed-TTS-3.0 when configured in `.env`, or `edge-tts` neural voices cached as MP3 on disk); (3) the browser's SpeechSynthesis with the most natural installed voice, ranking "Online (Natural)" and Google voices above robotic local ones (`js/voice_engine.js:294`), whenever an asset or request fails. Each new utterance invalidates the previous one (`js/voice_engine.js:601`), so a quick "Next step" never overlaps two voices. Web Audio earcons confirm, warn, navigate and alarm, all within 260–660 Hz (`js/audio_feedback.js:16`, `js/audio_feedback.js:17`).

### 5.4 Three-layer recovery (summary)

1. **Unrecognised → suggest.** Never guess; show Heard "…" + reason + 2–3 context-aware commands (`js/voice_parser.js:437`), selectable by any modality.
2. **Misinterpreted → undo.** Every state-changing command can be undone by one word or one dwell; the 5-second Undo button names what will be undone (`js/views/variant1_view.js:107`).
3. **High-risk → confirm.** Cancelling two or more timers asks first; "No" changes nothing ("Cancelled — nothing changed", `js/state.js:648`).

### 5.5 Cross-modality fallback and synergy

| Situation | Fails | Use instead |
|---|---|---|
| Loud fan, frying, other people talking | speech recognition | gestures; the "Heard" chip shows what was misheard |
| Both hands busy (pan + spatula) | gestures | voice |
| Poor light, steam, hand out of view | camera tracking | voice, or mouse/touch |
| Camera permission denied or model download fails | gestures (status "no-camera" / "model-error") | voice, mouse/touch, keyboard |
| Browser without Web Speech | voice | gestures, mouse/touch |
| Hearing impairment | earcons, TTS | visual twins: ✓ line, recovery box, flashing timer, "Step n of N" |
| Visual impairment | reading the screen | TTS of steps, ingredients, timers, recovery questions |

Modalities also work together within one task: a swipe to the next step stops the old speech and reads the new step (`js/state.js:101`, `js/state.js:103`), and the user can then say "Repeat" without moving the hand again; or the user dwells on Ingredients to see the list and says "Read ingredients" while stirring.

### 5.6 Verification status (honest limits)

* **Verified (V4, Windows, 2026-12-02):** `node --test` 77/77 pass; automated browser audit 47/47 checks in English and Chinese at 1280×800 and 1920×1080; walkthroughs ①–⑤ pass; 0 console errors. **Re-verified at V6 (dish photos):** `node --test` 79/79; the same 47/47 audit and walkthroughs ①–⑤ in all four language × size runs; all 8 Home photos and the Overview photo load at 960×600 with 0 broken images; the SVG fallback appears when a photo request is blocked. These checks used **simulated** hand events and **typed** voice transcripts in headless Chrome.
* **Verified (V10, Windows, 2026-12-03):** `node --test` 85/85; demo-server tests 17/17, including live edge-tts MP3s (English 17,712 bytes, Cantonese 20,592 bytes, second request served from cache); headless Chrome in English and Chinese against the demo server: backend `edge`, steps read with lang `en` / `yue`, 0 console errors, 0 broken assets; against plain `python -m http.server` the app falls back to the browser voice with 0 console errors. The Doubao tier was tested only with mocked responses (no API key was available).
* **Not yet verified with real hardware on V4:** live webcam gestures (thresholds above are defaults tuned on synthetic keypoints plus the Round-1 webcam feedback), live microphone recognition in a noisy kitchen, audible TTS and earcon volume, Chinese TTS voices.

---

## 6. Possible future extensions of your current design

1. **Formal usability evaluation.** Run think-aloud sessions, questionnaires, interviews and a small formal experiment (Human_Factor.pdf p.15) with the personas' groups, measuring the five goals in §4.2. A Keystroke-Level/GOMS estimate (Theories and Principles.pdf pp.17–26) could compare swipe vs voice for expert use, but the lecture notes it models only expert, error-free performance (p.26), so it cannot replace user testing for recognition errors.
2. **Multilingual and code-switching speech.** Hong Kong cooks mix Cantonese and English ("set 個 timer 五分鐘"). Add Cantonese recognition and a mixed-language grammar, in line with the internationalisation concern (Human_Factor.pdf p.53).
3. **Adaptive user profiles.** Remember text size, speech rate and dwell time per user; offer a "novice" profile (longer dwell, more cues) and an "expert" profile (shorter dwell, cues hidden), matching the three user types (Theories and Principles.pdf pp.33–35).
4. **Better recognition-error handling.** Use the recogniser's N-best list and confidence scores to suggest options; calibrate gesture thresholds per user and lighting; show a short on-screen gesture tutorial at first use.
5. **Noise-robust audio.** Detect ambient noise and raise earcon and TTS volume automatically; offer vibration on a paired phone or watch for timer alarms.
6. **Offline operation.** Bundle the handPose model weights so gestures work without a network.
7. **More content.** User-added recipes, serving-size scaling of quantities, step photos and short videos.

---

## 7. Updated responsibility of each group member

> **TODO for the group:** the roles below are copied from our Project Design Report ("Responsibility of Each Group Member"). The "final-stage contribution" column must be filled in by the group — this draft does not record who did what after 6 Nov 2026.

| Member | Student ID | Role in the Project Design Report | Final-stage contribution (report / prototype / video) |
|---|---|---|---|
| CHEUNG HIU YING | 57845517 | UI/UX Design & Visual Adaptation Lead — interface layouts, the card-centric focus mode design, dynamic font scaling and layout hierarchies | [TODO: group to confirm] |
| CHUNG YUK YING | 59285959 | Multimodal Interaction & Gesture Engineer — camera-based gesture tracking, spatial interaction logic (swiping, zooming, hovering), touchless navigation responsiveness | [TODO: group to confirm] |
| LAM YIN LOK | 59297590 | Speech & Audio Integration Specialist — speech command processing, TTS step reading, audio timer notifications | [TODO: group to confirm] |
| LEE CHUN KIT | 57306141 | System Architecture & Recipe Management Lead — recipe search and collection, audio-visual feedback / state confirmation, overall system testing | [TODO: group to confirm] |

---

## Appendix A — Code traceability (tag `V4`; line numbers re-checked at tag `V6`)

Each row was checked by `tools/verify_docs.py`: the file exists, the line exists, and the line contains the quoted text.

| Citation | Line contains | Used for |
|---|---|---|
| `js/state.js:13` | `SCREENS = Object.freeze` | three screens |
| `js/state.js:14` | `FONT_LEVELS = Object.freeze([0.85, 1.0, 1.2, 1.4, 1.6])` | text zoom 85–160 % |
| `js/state.js:20` | `TIMER_MIN_MS = 10_000` | 10 s timer minimum |
| `js/state.js:22` | `export const UNDOABLE_ACTIONS` | undoable actions |
| `js/state.js:57` | `one level, never nested` | one-level Undo |
| `js/state.js:204` | `'Back to overview'` | Exit leaves Focus |
| `js/state.js:212` | `Recipe complete. Enjoy your` | closure |
| `js/state.js:229` | `Already at step 1` | step-1 boundary |
| `js/state.js:235` | `inside Focus = previous step` | "Go back" in Focus |
| `js/state.js:247` | `dir === 'left' ? nextStep(state, action) : prevStep(state, action)` | swipe in Focus |
| `js/state.js:249` | `if (dir === 'right') return goHome(state, action);` | swipe right on Overview |
| `js/state.js:338` | `SOUND('timerDone')` | timer alarm |
| `js/state.js:339` | `Timer finished for` | spoken alarm |
| `js/state.js:387` | `active.length >= 2 && !action.force` | cancel-all confirm |
| `js/state.js:395` | `'Confirm cancel'` | confirm option |
| `js/state.js:396` | `'Keep timers'` | keep option |
| `js/state.js:418` | `already at the 10 s minimum` | −1 min floor |
| `js/state.js:448` | `left on ${t.label}` | spoken timer check |
| `js/state.js:467` | `function readIngredients` | read this step's ingredients |
| `js/state.js:530` | `SNAPSHOT_FIELDS` | Undo snapshot |
| `js/state.js:574` | `function undo(state, action)` | Undo |
| `js/state.js:597` | `endAt: now + t.remainingMs` | timers resume from shown time |
| `js/state.js:604` | `Undone. Back to step` | spoken Undo |
| `js/state.js:609` | `function ambiguousOpen` | "open egg" |
| `js/state.js:648` | `Cancelled — nothing changed` | dismiss |
| `js/voice_parser.js:37` | `focus: Object.freeze(['Next step'` | Focus cues |
| `js/voice_parser.js:41` | `CLOSURE_COMMANDS` | closure cues |
| `js/voice_parser.js:251` | `return A('FONT_UP')` | "Bigger" |
| `js/voice_parser.js:253` | `return A('FONT_DOWN')` | "Smaller" |
| `js/voice_parser.js:260` | `A('TTS_MUTE_TOGGLE')` | "Mute" |
| `js/voice_parser.js:263` | `return A('TTS_REPEAT')` | "Repeat" |
| `js/voice_parser.js:271` | `filter: 'saved'` | "Saved recipes" |
| `js/voice_parser.js:276` | `filter: 'easy'` | "Easy recipes" |
| `js/voice_parser.js:281` | `return A('SEARCH', { query: m[1].trim() })` | "Search curry" |
| `js/voice_parser.js:300` | `return A('AMBIGUOUS_OPEN'` | "open egg" |
| `js/voice_parser.js:308` | `return A('SAVE')` | "Save" |
| `js/voice_parser.js:310` | `A('START_COOKING')` | "Start cooking" |
| `js/voice_parser.js:515` | `tag(A('GO_HOME'))` | "Go home" |
| `js/voice_parser.js:320` | `return A('EXIT_FOCUS')` | "Exit" |
| `js/voice_parser.js:323` | `return A('TIMER_PAUSE')` | "Pause timer" |
| `js/voice_parser.js:324` | `return A('TIMER_RESUME')` | "Resume timer" |
| `js/voice_parser.js:335` | `return A('OPEN_INGREDIENTS')` | "Ingredients" |
| `js/voice_parser.js:338` | `return A('NEXT_STEP')` | "Next step" |
| `js/voice_parser.js:339` | `return A('PREV_STEP')` | "Go back" |
| `js/voice_parser.js:354` | `return A('TIMER_ADD'` | "Set timer for 5 minutes" |
| `js/voice_parser.js:363` | `type: 'UNRECOGNISED'` | unrecognised result |
| `js/voice_parser.js:379` | `A('CONFIRM_RECOVERY')` | "Confirm" |
| `js/voice_parser.js:381` | `A('DISMISS_RECOVERY')` | "No" |
| `js/voice_parser.js:385` | `A('CONFIRM_RECOVERY', { index: idx })` | "first", "second" |
| `js/voice_parser.js:394` | `const UNDO_RE` | "Undo", "Cancel that", "Wrong command" |
| `js/voice_parser.js:402` | `return A('TIMER_CANCEL_ALL')` | "Cancel all timers" |
| `js/voice_parser.js:408` | `A('TIMER_ADJUST', { deltaMs: ms })` | "Add 1 minute" |
| `js/voice_parser.js:414` | `A('TIMER_ADJUST', { deltaMs: -ms })` | "Take off 1 minute" |
| `js/voice_parser.js:418` | `return A('TIMER_CHECK')` | "Check timer" |
| `js/voice_parser.js:420` | `return A('OPEN_TIMER_PANEL')` | "Open timers" |
| `js/voice_parser.js:424` | `return A('READ_INGREDIENTS')` | "Read ingredients" |
| `js/voice_parser.js:437` | `export function suggestForUnrecognised` | "Did you mean…?" |
| `js/voice_parser.js:451` | `tim\|min\|sec\|clock\|alarm` | timer-like words |
| `js/voice_parser.js:452` | `Set timer for 5 minutes` | suggestion 1 |
| `js/voice_parser.js:453` | `add('Check timer'` | suggestion 2 |
| `js/voice_parser.js:454` | `Add 1 minute` | suggestion 3 |
| `js/voice_engine.js:14` | `RESTART_DELAY_MS = 300` | auto-restart delay |
| `js/voice_engine.js:132` | `r.continuous = true` | continuous recognition |
| `js/voice_engine.js:133` | `r.interimResults = true` | interim results |
| `js/voice_engine.js:197` | `safeStart()` | auto-restart |
| `js/voice_engine.js:294` | `export function rankVoice` | natural-voice ranking (tier 3) |
| `js/voice_engine.js:334` | `export function createTTS` | TTS (4 tiers: static pack + server + browser) |
| `js/voice_engine.js:601` | `generation += 1` | newest utterance wins |
| `js/audio_feedback.js:4` | `older adults lose high-frequency hearing first` | earcon rationale |
| `js/audio_feedback.js:16` | `FREQ_MIN = 260` | earcon floor |
| `js/audio_feedback.js:17` | `FREQ_MAX = 660` | earcon ceiling |
| `js/gesture_core.js:34` | `alpha: 0.35` | EMA |
| `js/gesture_core.js:35` | `activeRegion: Object.freeze({ x0: 0.15, x1: 0.85, y0: 0.15, y1: 0.75 })` | C-D region |
| `js/gesture_core.js:39` | `fistCurlRatio: 0.78` | fist guard (grab retired V8) |
| `js/gesture_core.js:43` | `swipeWindowMs: 420` | swipe window |
| `js/gesture_core.js:44` | `swipeMinDx: 0.18` | swipe distance |
| `js/gesture_core.js:45` | `swipeAxisRatio: 1.5` | swipe axis |
| `js/gesture_core.js:46` | `swipeCooldownMs: 900` | swipe cooldown |
| `js/gesture_core.js:49` | `pinchEngageRatio: 0.45` | pinch engage |
| `js/gesture_core.js:52` | `pinchMoveStep: 0.045` | pinch-and-move step |
| `js/gesture_core.js:173` | `o.mirrorInput ? 1 - k.x / W` | single mirror |
| `js/gesture_core.js:201` | `o.alpha * (tx - cursor.x)` | EMA update |
| `js/gesture_core.js:227` | `bestDx > o.swipeMinDx` | swipe test |
| `js/gesture_core.js:255` | `type: 'pinch', dir: d > 0 ? 'up' : 'down'` | pinch event |
| `js/gesture_core.js:285` | `createDwellTracker({ ms = 800 }` | dwell 0.8 s |
| `js/gesture_engine.js:224` | `window.ml5.handPose({ flipped: false, maxHands: 1 })` | handPose |
| `js/gesture_engine.js:311` | `model.detectStart(video, onResults)` | detectStart |
| `js/pointer.js:19` | `const PAD = 12` | invisible padding |
| `js/pointer.js:86` | `strokeDashoffset` | dwell ring |
| `js/state.js:101` | `{ kind: 'cancelSpeech' }` | new step stops old speech |
| `js/state.js:103` | `stepSpeech(recipe, index)` | new step is read aloud |
| `js/pointer.js:122` | `Number(el.dataset.dwell) \|\| 800` | per-target dwell |
| `js/app.js:30` | `FEEDBACK_WINDOW_MS = 5000` | 5 s Undo window |
| `js/app.js:281` | `dispatch({ type: 'SWIPE', dir: ev.dir }, source)` | swipe |
| `js/app.js:283` | `'FONT_UP' : 'FONT_DOWN'` | pinch → text size |
| `js/app.js:309` | `screenEl.addEventListener('click'` | mouse / touch |
| `js/app.js:435` | `dispatch({ type: 'TIMER_TICK' }` | timer tick |
| `js/demo_controls.js:228` | `case 'd': toggle()` | key D |
| `js/demo_controls.js:229` | `case 'c': toggleClean()` | key C |
| `js/demo_controls.js:231` | `case 'ArrowRight': sim('swipe-left')` | → key |
| `js/demo_controls.js:232` | `case 'ArrowLeft': sim('swipe-right')` | ← key |
| `js/views/variant1_view.js:5` | `5 filter pills (All / Easy / Medium / Hard / Saved)` | filters |
| `js/views/variant1_view.js:6` | `colour-blind safe` | badges |
| `js/views/variant1_view.js:67` | `<b class="v1-em">` | duration emphasis |
| `js/views/variant1_view.js:107` | `undoButton(vm, { cls: 'v1-undo' })` | Undo bar |
| `js/views/variant1_view.js:160` | `g('SET_FILTER', { filter: p.filter })` | filter pill |
| `js/views/variant1_view.js:167` | `g('OPEN_RECIPE', { id: r.id })` | recipe card |
| `js/views/variant1_view.js:183` | `data-search-form` | search box |
| `js/views/variant1_view.js:233` | `readIngredientsButton({ cls: 'v1-read-all', all: true })` | Read all ingredients |
| `js/views/variant1_view.js:267` | `g('EXIT_FOCUS')` | Exit |
| `js/views/variant1_view.js:268` | `g('TOGGLE_INGREDIENTS', null, { dwell: 600 })` | 0.6 s dwell |
| `js/views/variant1_view.js:289` | `here.has(i.name) ? 'is-now'` | highlight step items |
| `js/views/variant1_view.js:295` | `readIngredientsButton({ cls: 'v1-read-step' })` | Read ingredients |
| `js/views/variant1_view.js:306` | `a hand cursor cannot scroll` | paging |
| `js/views/variant1_view.js:307` | `live >= 2 ?` | Cancel all shown |
| `js/views/variant1_view.js:340` | `g('TIMER_ADD', { durationMs: step.timerSec * 1000, label })` | step timer chip |
| `js/views/variant1_view.js:362` | `vm.canPrev ? '' : ' aria-disabled` | disabled Prev |
| `js/views/variant1_view.js:369` | `g('NEXT_STEP')` | Next |
| `js/views/variant1_view.js:375` | `function closure` | closure screen |
| `js/views/recovery_ui.js:43` | `${g('UNDO')}` | Undo disabled-not-hidden |
| `js/views/recovery_ui.js:55` | `export function countdownBar` | countdown bar |
| `js/views/recovery_ui.js:73` | `Heard “{h}”` | Heard "…" |
| `js/views/recovery_ui.js:115` | `t('Dismiss')` | Dismiss |
| `js/views/recovery_ui.js:116` | `deltaMs: 60000` | +1 min |
| `js/views/recovery_ui.js:117` | `deltaMs: -60000` | −1 min |
| `js/views/recovery_ui.js:118` | `TIMER_RESUME` | pause / resume |
| `js/views/recovery_ui.js:119` | `ctl('TIMER_CHECK', { timerId: tm.id }` | Check one timer |
| `js/views/recovery_ui.js:120` | `ctl('TIMER_CANCEL', id, icon('close')` | Cancel |
| `js/views/recovery_ui.js:131` | `minutes = [1, 3, 5]` | New 1/3/5 min |
| `js/views/timer_pager.js:42` | `pages = Math.max(1, Math.ceil(rows.length / per))` | timer paging |
| `js/recipes.js:14` | `dots: '●○○'` | Easy badge |
| `js/recipes.js:15` | `dots: '●●○'` | Medium badge |
| `js/recipes.js:16` | `dots: '●●●'` | Hard badge |
| `css/variant-1-v3.css:10` | `--ink: #1F1A17` | ink colour |
| `css/variant-1-v3.css:18` | `--paper: #FAF6F0` | paper colour |
| `css/variant-1-v3.css:253` | `text-align: left` | left-aligned step text |
| `css/base.css:19` | `--target-min: 56px` | 56 px targets |
| `css/base.css:155` | `[data-gesture][aria-disabled="true"]` | disabled-not-hidden |
| `css/base.css:157` | `border-style: dashed` | dashed disabled border |
| `js/recipes.js:71` | `photo: 'assets/dishes/fried-rice.jpg'` | dish photo path |
| `js/views/variant1_view.js:32` | `export function dishPhoto(recipe, esc)` | photo renderer |
| `js/views/variant1_view.js:49` | `img.addEventListener('error', fallback, { once: true })` | photo error listener |
| `js/views/variant1_view.js:44` | `img.insertAdjacentHTML('afterend', r.svg)` | SVG fallback |
| `css/variant-1-v3.css:165` | `object-fit: cover` | photo crop, no distortion |
| `tests/state.test.mjs:34` | `#V6 every recipe has a real dish photo` | photo test |

## Appendix B — CS3483 sources actually used (text extracted on Windows, page = PDF page)

* *Theories and Principles.pdf* pp.1, 6–7 (OAI, task analysis, action frequency), 17–26 (KLM/GOMS), 27–30 (stages of action, gulfs), 31–42 (Eight Principles).
* *Human_Factor.pdf* pp.7–9 (goals), 15 (evaluation), 23 (diversity), 29 (colour blindness), 30–42 (Gestalt, intensity, size), 44 (eye movement), 45–46 (hearing), 49–52 (memory, recognition), 53 (international), 54 (disabilities), 56 (elderly).
* *Guidelines.pdf* pp.2, 7–12 (menus, depth vs breadth, Hick's law), 22 (disable rather than remove), 29–36 (secondary windows, dialog boxes), 40 (message boxes), 44–47 (controls, Fitts' law), 71 (progress indicator).
* *Natural User Interface - Input and Output Devices.pdf* pp.1–8 (NUI, absolute/relative, direct/indirect, C-D ratio), 20–26 (data glove, pinch glove, camera-based recognition).
* *Introduction to Multimodal Interface Design.pdf* pp.19 (QuickTime drawer), 44–50 (recognition-based interfaces).
* *Handpose.pdf* pp.2–5 (ml5 handPose API).
* Canvas pages: *Project Final Report* (suggested contents 1–7), *Video Demonstration*, *Course Information*, announcement *Submission of project design report*; *Project Description.docx*; *Project Design Report (figure versions).docx*.
