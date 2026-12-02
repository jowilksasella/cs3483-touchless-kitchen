"""Build docs/Video_Demo_Script_5min.md and docs/Video_Demo_Captions.srt from ONE timeline,
so the narration table and the SRT captions can never drift apart.
Edit DATA below, then: python tools/build_video_docs.py   (run on Windows from the repo root)
Format:  ROW|<report item>|<screen / action>|<on-screen caption / callout>
         C|<seconds on screen>|<pause before this cue, s>|<caption line 1> // <caption line 2>
The spoken narration of a row = its caption cues read in order."""
import os, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = r'''
ROW|Intro (items 2–5)|[LIVE] Title card 2 s, then the app on Home (`index.html`, clean mode [C]). Presenter stands about 1 m from the webcam, hand visible in the camera preview.|**Touchless Kitchen Interface** · CS3483 Group 1 · hand + voice, no touch
C|4.0|0.5|Hi, we are Group 1. This is the // Touchless Kitchen Interface.
C|5.0|0|It is a recipe app you control // with your hand and your voice,
C|5.0|0|so you never touch the screen // with wet or oily hands.
ROW|Item 2 structure · Item 3 Home (Fig. 1–2)|[LIVE] Home. Say "Easy recipes" (3 cards stay). Say "Saved recipes", then "Show all". Say "Search curry", then "Clear search". Point the hand cursor at Fried Rice and hold still 0.8 s (dwell ring fills). [D] backup: type the phrases in the D-panel voice box; arrow/select buttons for gestures.|"3 levels: Home → Overview → Focus" · "Filters: All / Easy / Medium / Hard / Saved" · "●○○ + word = colour-blind safe (Human_Factor p.29)"
C|4.5|0.5|The app has only three levels: Home, // Recipe Overview, and the cooking page.
C|4.0|0|On Home, eight recipes sit // in a four-by-two grid.
C|4.5|0|I say "Easy recipes", and only // the three easy dishes stay.
C|5.0|0|Each badge shows dots and a word, // so it works without colour.
C|4.5|0|Saved recipes have their own filter, // and I can also say "Search curry".
C|5.0|0|Now I point at Fried Rice // and hold still to open it.
ROW|Item 3 Overview + Focus (Fig. 3–5)|[LIVE] Overview of Fried Rice. Say "Save" (button turns to Saved), say "Start cooking". Focus step 1: point out the large left-aligned text. Go to step 3 with two swipes left. Pinch thumb + index and move the hand up twice (text grows to 140 %), then say "Smaller". [D] backup: type "bigger" / "smaller".|"One step per screen" · "Left-aligned text: eye movement (Human_Factor p.44)" · "Pinch-and-move = text size 85–160 %"
C|4.5|2.0|The Overview lists the ingredients // and every step.
C|4.0|0|I say "Save", then "Start cooking".
C|5.0|0|Cooking mode shows one step at a time, // in large, left-aligned text.
C|4.0|0|Times like "5 minutes" // are highlighted.
C|5.0|0|I'm standing back, so I pinch // and move my hand up. The text grows.
C|4.0|0|Saying "Smaller" brings it back.
ROW|Item 3.4 ingredients during a step (Prof. Wong comment 1) (Fig. 6)|[LIVE] Focus step 3. Hold the hand cursor still on "Ingredients" (0.6 s dwell ring fills) → drawer opens, "Cooked rice" highlighted. Say "Read ingredients" (TTS reads only this step's ingredient with its quantity). Say "Close ingredients". [D] backup: D-panel dwell/select simulation.|"Professor's question 1: ingredients during a step" · "Modeless drawer: step stays visible (Guidelines p.32)" · "Eyes-free: Read ingredients (TTS)"
C|4.5|1.5|Our professor asked how users check // ingredients during a step.
C|5.0|0|I hold my hand on "Ingredients" // for just over half a second.
C|5.0|0|A drawer opens on the left, and this // step's items are highlighted.
C|4.0|0|The step itself stays on screen.
C|5.0|0|With my eyes on the pan, I say // "Read ingredients",
C|4.5|0|and it reads only what // this step needs.
ROW|Item 3.5 timers during a step (Prof. Wong comment 1) (Fig. 7)|[LIVE] Say "Set timer for 5 minutes", then "Open timers". Hold on "+1 min" on that row (0.8 s dwell: 5:00 → about 6:00), then hold on "Pause". Say "Check timer" (TTS: "… left on …, paused"). **Cut** to a 10-second timer started before the take ("Set timer for 10 seconds") ringing: row flashes, chime + "Timer finished for …"; hold on "Dismiss". [D] backup: walkthrough ③ (10-second voice timer).|"Timer lifecycle: start · +1 min · pause · check · alarm · dismiss" · "Modeless panel (Guidelines p.32)" · "Every sound has a visual twin (Human_Factor p.54)"
C|4.0|1.0|Timers work the same way. // I say "Set timer for 5 minutes".
C|5.0|0|"Open timers" shows the panel on the right, // again without hiding the step.
C|5.0|0|Each timer has big buttons: add or // remove a minute, pause, check, cancel.
C|4.5|0|I hold on "+1 min", then "Pause".
C|5.0|0|Without looking, I say "Check timer", // and it tells me the time left.
C|5.0|1.0|When a timer ends, it chimes, flashes, // and says which timer finished.
C|4.0|0|Holding "Dismiss" clears it.
ROW|Item 3.6 + 5.4 recovery (Prof. Wong comment 2) (Fig. 8–11)|[LIVE] Before this shot: 2 timers active (the paused 5 min timer + "New 3 min"). Say "timmy" → recovery box (Heard "timmy" · Not understood + 3 options) → hold on option 2 "Check timer". Swipe left by "accident" (step 3 → 4) → say "Undo" (back to step 3, timers keep running). Say "Cancel all timers" → confirm box → say "No". Swipe right twice to step 1, swipe right again → hint "Already at step 1". Cut to Home: say "Open egg" → pick-one box → say "No". [D] backup: walkthrough ④ (Undo, Did you mean, confirm) and typed "timmy".|"Layer 1: unrecognised → Heard + reason + Did you mean" · "Layer 2: wrong intent → Undo (Shneiderman #6)" · "Layer 3: risky → confirm (Shneiderman #5)" · "Swipe right never leaves cooking; only Exit"
C|4.5|1.0|Next, mistakes. Speech and gesture // recognition are never perfect,
C|4.0|0|so we built three layers // of recovery.
C|5.0|0|If the app hears something // like "timmy", it doesn't guess.
C|5.0|0|It shows what it heard, why it failed, // and three likely commands.
C|4.0|0|I hold on number two, "Check timer".
C|5.0|1.0|If a command is understood but wrong, // like this accidental swipe,
C|4.5|0|I just say "Undo". // The previous step comes back,
C|4.5|0|and my timers keep running // without a jump.
C|5.0|1.0|Risky commands ask first. // "Cancel all timers" needs a confirm,
C|4.0|0|and "No" keeps them.
C|5.0|1.0|On step one, a swipe right never // throws me out of cooking.
C|4.0|0|Only "Exit" leaves this page.
C|5.0|1.0|And if I say "Open egg", it asks // which of three dishes I mean.
ROW|Item 4 design justification (theory callouts)|[LIVE or screen recording] Back in Focus step 3 with the timers panel open; slow pan / zoom in the editor onto: a 56 px button, the Home grid, the drawer + panel, the Undo bar, the status bar "Heard" chip.|"Fitts' law: ≥ 56 px targets + 12 px padding (Guidelines pp.45–47)" · "Depth vs breadth: ≤ 3 levels, 4–8 items; Hick's law (Guidelines pp.9–11)" · "Shneiderman's 8 principles (Theories pp.31–42)" · "Earcons 260–660 Hz (Human_Factor p.46)"
C|4.0|1.5|These choices come from // the course theories.
C|5.0|0|Every button is at least 56 pixels, // following Fitts' law.
C|5.5|0|Three levels with eight choices follow // the depth-versus-breadth guideline
C|3.0|0|and Hick's law.
C|5.0|0|The drawer and timer panel are // modeless windows, so cooking continues.
C|5.0|0|Undo and clear messages apply // Shneiderman's rules on errors and reversal.
C|5.0|0|Sounds stay between 260 and 660 hertz // for older ears,
C|5.0|0|and every sound also has a visual signal // for users who cannot hear it.
ROW|Item 5 alternative modalities: hand + voice synergy|[LIVE] Turn on the extractor fan (or play kitchen noise): swipe left → next step. Hold a pan with both hands: say "Repeat" → step read again. Click "Next" with the mouse, then press → (arrow key). [D] backup: arrow keys + typed "repeat".|"Noise → gestures · busy hands → voice · mouse / touch / keys → backup"
C|4.5|1.0|Hand and voice cover each other.
C|5.0|0|When the fan is loud, // I swipe left for the next step.
C|5.0|0|When both hands hold a pan, // I say "Repeat" to hear it again.
C|5.0|0|A mouse, touch screen or arrow keys // also work as a backup.
ROW|Item 3 Closure (Fig. 12) + outro|[LIVE] Swipe left to the last step and hold on "Finish" (0.8 s dwell) → "Recipe complete" (closure). Say "Exit" → Overview. End card: group number, member names, "Thank you".|"Closure: beginning, middle, end (Shneiderman #4)" · End card: Group 1 · CHEUNG HIU YING · CHUNG YUK YING · LAM YIN LOK · LEE CHUN KIT
C|4.5|2.0|On the last step, "Finish" // shows "Recipe complete",
C|5.0|0|with clear next actions. // "Exit" takes us back to the Overview.
C|4.5|0|Hand, voice and a safety net // for mistakes:
C|5.0|0|that is our Touchless Kitchen. // Thank you for watching.
'''

def fmt_srt(t):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'

rows, clock = [], 0.0
for line in DATA.strip().split('\n'):
    kind, *parts = line.split('|')
    if kind == 'ROW':
        rows.append({'item': parts[0], 'action': parts[1], 'caption': parts[2], 'cues': []})
    elif kind == 'C':
        dur, gap, txt = float(parts[0]), float(parts[1]), '|'.join(parts[2:])
        start = clock + gap; end = start + dur; clock = end
        rows[-1]['cues'].append((start, end, [x.strip() for x in txt.split('//')]))

srt, n = [], 0
for r in rows:
    for (a, e, ls) in r['cues']:
        n += 1
        srt.append(f'{n}\n{fmt_srt(a)} --> {fmt_srt(e)}\n' + '\n'.join(ls) + '\n')
with open(os.path.join(ROOT, 'docs', 'Video_Demo_Captions.srt'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('\n'.join(srt))

def mmss(t): t = int(math.floor(t)); return f'{t // 60}:{t % 60:02d}'
words = 0
table = ['| Timestamp | Report item | Screen / action (real webcam + mic = [LIVE]; [D] = demo-panel backup) | Spoken narration (read exactly; = the captions) | On-screen caption / callout |',
         '|---|---|---|---|---|']
for r in rows:
    narr = ' '.join(' '.join(ls) for (_, _, ls) in r['cues'])
    words += len(narr.split())
    a, e = r['cues'][0][0], r['cues'][-1][1]
    table.append(f"| {mmss(a)}–{mmss(e)} | {r['item']} | {r['action']} | {narr} | {r['caption']} |")
end = rows[-1]['cues'][-1][1]
spoken = sum(e - a for r in rows for (a, e, _) in r['cues'])
head = f'''# Video Demonstration Script (≤ 5 min) — Touchless Kitchen Interface, Group 1

**Canvas requirements** (*Video Demonstration*): a screencast or other suitable form that highlights the main features "according to items 2., 3., 4. and 5." of the final report; **not longer than 5 minutes**, mp4 suggested; **narration and captions in English**.

**This timeline:** {n} caption cues, narration ends at **{mmss(end)}** ({end:.1f} s), {words} spoken words (about {words / (spoken / 60):.0f} words per minute while speaking). Leave the last 15 s of the 5-minute limit as a safety margin; do not let the edited video pass 4:50.

**Source of truth.** This table and `Video_Demo_Captions.srt` are both generated by `tools/build_video_docs.py` from one timeline. To re-time, edit the DATA block there and run `python tools/build_video_docs.py`; never edit only one of the two files.

## Recording setup (do this before the take)

1. Run the app as in `README_HOW_TO_RUN.txt` (`Start_Demo.bat`, Chrome). Allow camera and microphone. English UI (`EN`).
2. Press **C** for clean recording mode (hides the developer panel and the language toggle). Keep **D** (demo panel) ready only for backup shots marked [D].
3. Check the status bar before you start: Camera and Mic must no longer say "off", the hand skeleton must appear in the camera preview, and "Voice: on". Do one test phrase ("Next step") and check that "Heard: …" shows it; hold the cursor on a card for 0.8 s to confirm dwell selection.
4. Prepare for the recovery scene: 2 timers must be active. Prepare a separate 10-second timer take for the alarm.
5. Record narration in a quiet room (voice-over), or live; burn in `Video_Demo_Captions.srt` or upload it as a caption track in the editor.
6. Every action marked [LIVE] **needs the real webcam and microphone** and has **not** been verified on real hardware by the automated tests (see the checklist in `HANDOFF.md`). If a live gesture fails twice, use the [D] backup for that shot and keep the narration unchanged.

## Timeline

'''
foot = '''

## Theory callouts used (all from CS3483 materials, see report §4)

| Callout | Source |
|---|---|
| 3 levels, 4–8 items per level, breadth over depth, Hick's law | Guidelines.pdf pp.9–11 |
| Fitts' law, larger hot zone | Guidelines.pdf pp.45–47 |
| Modeless secondary windows for on-going tasks | Guidelines.pdf p.32 |
| Message box: problem + cause + solution | Guidelines.pdf p.40 |
| Shneiderman #4 closure, #5 error handling, #6 reversal, #2 cater to universal usability | Theories and Principles.pdf pp.32, 37, 38, 40 |
| Left-aligned text (centred text is hard to read) | Human_Factor.pdf p.44 |
| Colour blindness 8 % of males | Human_Factor.pdf p.29 |
| High-frequency hearing declines with age; background noise | Human_Factor.pdf pp.45–46 |
| Tones converted to visual signals for hearing impairments | Human_Factor.pdf p.54 |
| Recognition-based interfaces need feedback for recognition errors | Introduction to Multimodal Interface Design.pdf p.50 |
'''
with open(os.path.join(ROOT, 'docs', 'Video_Demo_Script_5min.md'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(head + '\n'.join(table) + foot)
print(f'rows {len(rows)}, cues {n}, end {end:.1f}s ({mmss(end)}), words {words}')
