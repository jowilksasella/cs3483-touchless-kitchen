// Touchless Kitchen Interface — i18n (Traditional Chinese 繁體書面語 + English).
//
// PURE module (no DOM at import time; Node-testable):
//   - lang: ?lang=zh|en  →  localStorage 'touchlessKitchen.lang'  →  default 'zh'
//   - t(english, params): UI strings are keyed by their English text, so a
//     missing translation silently falls back to English.
//   - trMsg(message): translates state.js / voice_parser.js feedback messages
//     in the UI layer (state.js stays pure and English; tests unchanged).
//   - speechZh(text, recipe): Chinese text for a state.js `speak` effect.
//   - localizeRecipe(r): recipe copy with Chinese name/ingredients/steps for views
//     (English kept as nameEn / nameEn on ingredients: timer labels stay canonical).
// Voice recognition stays en-US: spoken commands are always English.

import { RECIPES } from './recipes.js';

export const LANGS = Object.freeze(['zh', 'en']);
export const LANG_KEY = 'touchlessKitchen.lang';
export const DEFAULT_LANG = 'zh';

let current = DEFAULT_LANG;

/** ?lang= wins, then saved choice, then zh. `storage` may be null or throw. */
export function detectLang(search = '', storage = null) {
  try {
    const q = new URLSearchParams(search).get('lang');
    if (LANGS.includes(q)) return q;
  } catch { /* ignore */ }
  try {
    const s = storage?.getItem(LANG_KEY);
    if (LANGS.includes(s)) return s;
  } catch { /* private mode */ }
  return DEFAULT_LANG;
}

export function setLang(l) { current = LANGS.includes(l) ? l : DEFAULT_LANG; return current; }
export function getLang() { return current; }
export const isZh = () => current === 'zh';
export const htmlLang = (l = current) => (l === 'zh' ? 'zh-Hant' : 'en');

// ------------------------------------------------------------------ UI dictionary (English key → 繁體中文)
export const ZH = {
  // screens / common
  'Home': '主頁', 'Recipe overview': '食譜概覽', 'Cooking focus mode': '烹調專注模式', 'Recipe complete': '食譜完成',
  'Voice commands': '語音指令', 'Say': '說', 'Recipes': '食譜', 'Back': '返回', 'Save': '收藏', 'Saved': '已收藏',
  'Ingredients': '材料', 'Steps': '步驟', 'Start cooking': '開始烹調', 'Exit': '離開', 'Close': '關閉',
  'Prev': '上一步', 'Next': '下一步', 'Finish': '完成', 'Repeat': '重讀', 'Resume': '繼續', 'Pause': '暫停',
  'Unmute': '取消靜音', 'Read step': '朗讀步驟', 'Read aloud': '朗讀', 'Read': '朗讀', 'Pause reading': '暫停朗讀',
  'Dismiss': '關閉', 'Done!': '完成！', 'Done': '完成', 'DONE': '完成', 'Text size': '字體大小',
  'Smaller text': '縮小字體', 'Bigger text': '放大字體', 'Last step': '回到最後一步', 'Back to overview': '返回概覽',
  'All recipes': '全部食譜', 'Show all': '顯示全部', 'Clear search': '清除搜尋', 'Search recipes': '搜尋食譜',
  'More below': '下方還有', 'Step {n}': '第 {n} 步', 'STEP {n}': '第 {n} 步', 'Step {n} of {total}': '第 {n} 步／共 {total} 步',
  'of {total}': '共 {total} 步', '{n} of {total}': '{n} / {total}', 'All {n} steps done': '已完成全部 {n} 個步驟',
  '{m} min': '{m} 分鐘', '{s} servings': '{s} 人份', '({n} steps)': '（共 {n} 步）', '{n} steps': '{n} 個步驟',
  '{n} ingredients': '{n} 種材料', 'Saved ({n})': '收藏（{n}）', 'Microphone: {s}': '麥克風：{s}',
  'Listening': '聆聽中', 'No mic': '沒有麥克風', 'Mic off': '麥克風關閉', 'Mic': '麥克風',
  'Say {cmd}': '說 {cmd}', '{d} timer': '{d}計時', 'Start {d} timer': '開始 {d}計時', 'Start {d}': '開始 {d}',
  'Start timer': '開始計時', 'Step timer running': '步驟計時中', '{d} step {n}': '{d} · 第 {n} 步', '+{n} more': '另有 {n} 個',
  'Go to step {n}': '前往第 {n} 步', 'Next step': '下一步', 'Previous step': '上一步', 'Finish recipe': '完成食譜',
  'Exit cooking mode to the overview': '離開烹調模式，返回概覽', 'Close ingredients': '關閉材料',
  // V1
  'matching “{q}”': '符合「{q}」', 'quick (15 min or less)': '快速（15 分鐘或以內）', 'saved': '已收藏',
  'No recipes {what}.': '沒有食譜（{what}）。', 'Say “Show all” or try “Search curry”.': '說 “Show all”，或試說 “Search curry”。',
  'Search a dish …   or say “Search curry”': '搜尋菜式…　或說 “Search curry”', 'Showing {a} of {b} · {what}': '顯示 {a} / {b} 個 · {what}',
  'Point at a card, hold or grab': '指向食譜卡，停留或握拳', 'Swipe right = back': '向右揮手 = 返回',
  'Highlighted = needed for this step': '已標示 = 此步驟需要', 'Ingredients for this step:': '此步驟材料：',
  'Swipe left = next · right = back': '向左揮手 = 下一步 · 向右 = 返回',
  'Enjoy your {name}! All {n} steps done.': '請享用{name}！已完成全部 {n} 個步驟。', 'Say “Exit” for the overview': '說 “Exit” 返回概覽',
  // V2
  'Tonight': '今晚推介', 'Featured': '精選', 'Speak any command below': '說出下列任何一個指令', 'Voice needs Chrome': '語音需使用 Chrome',
  'Use gestures or the mouse': '請改用手勢或滑鼠', 'Mic blocked': '麥克風被封鎖', 'Allow the microphone in Chrome': '請在 Chrome 允許使用麥克風',
  'Mic unavailable': '麥克風無法使用', 'Select to try again': '選擇以重試', 'Select to start listening': '選擇以開始聆聽', 'Nothing yet': '暫未聽到',
  'No recipes matching “{q}”.': '沒有符合「{q}」的食譜。', 'No recipes saved yet.': '尚未收藏任何食譜。', 'No recipes in this filter.': '此篩選下沒有食譜。',
  'Select “All” or say “Show all”. Saved recipes appear here after you say “Save” on a recipe.': '選擇「全部」或說 “Show all”。在食譜頁說 “Save” 後，收藏的食譜會在此顯示。',
  'Touchless Kitchen · Recipe journal': '免觸控廚房 · 食譜誌', 'What shall we cook today?': '今天煮甚麼好？', 'Filter recipes': '篩選食譜',
  'All': '全部', 'Quick ≤ 15 min': '快速 ≤ 15 分鐘', 'Search dishes…': '搜尋菜式…', 'Voice': '語音', 'Last heard': '最近聽到', 'Try saying': '試說',
  'Recipe journal': '食譜誌', 'ready': '已備妥', 'not ready': '未備妥', 'Prep checklist': '備料清單', '{a} / {b} ready': '已備 {a} / {b}',
  'The method': '做法', 'Method preview': '做法預覽', '+ {n} more — one at a time in cooking mode': '＋另有 {n} 步 — 烹調模式中逐步顯示',
  'No timing on this step': '此步驟無需計時', 'Needed for this step': '此步驟需要', 'This step': '此步驟',
  'No ingredients — technique only': '無需材料 — 純技巧步驟', 'Bon appétit — your {name} is ready.': '請慢用 — 你的{name}已經完成。',
  'Plate it while it is hot. Say “Exit” for the overview or “Go back” to see the last step again.': '趁熱上碟。說 “Exit” 返回概覽，或說 “Go back” 再看最後一步。',
  // V3
  'Standard': '標準', 'Large': '大字', 'Senior XL': '長者特大', 'Text': '字體', 'Grab': '握拳', 'Text size presets': '字體大小預設',
  'No recipes match “{q}”.': '沒有符合「{q}」的食譜。', 'No recipes here.': '這裡沒有食譜。', 'Select “All recipes” or say “Show all”.': '選擇「全部食譜」或說 “Show all”。',
  'Clear “{q}”': '清除「{q}」', 'Voice muted': '語音已靜音', 'Voice on': '語音開啟', 'Point + hold 0.9 s': '指向並停留 0.9 秒', 'select': '選擇',
  'Close hand': '握拳', 'select now': '立即選擇', 'Swipe right': '向右揮手', 'back': '返回', 'Swipe left': '向左揮手', 'next': '下一步',
  'Pinch + move': '捏合並移動', 'text size': '字體大小', '+ {n} more steps — shown one at a time when cooking': '＋另有 {n} 步 — 烹調時逐步顯示',
  'Now': '現在', 'No timer': '無計時', 'this step': '此步驟', 'Uses': '使用', 'Enjoy your {name}. All {n} steps are done.': '請享用{name}。全部 {n} 個步驟已完成。',
  // app chrome: chips, toast sources, switcher, legend
  'Camera: starting…': '鏡頭：啟動中…', 'Camera: show your hand': '鏡頭：請舉起手', 'Camera: hand detected': '鏡頭：已偵測到手',
  'Camera: not found': '鏡頭：找不到', 'Camera: blocked': '鏡頭：已被封鎖', 'Camera: hand model failed': '鏡頭：手部模型載入失敗', 'Camera: off': '鏡頭：關閉',
  'Mic: off (click to start)': '麥克風：關閉（點擊啟動）', 'Mic: listening': '麥克風：聆聽中', 'Mic: unavailable': '麥克風：無法使用',
  'Mic: blocked': '麥克風：已被封鎖', 'Mic: needs Chrome': '麥克風：需使用 Chrome', 'Mic: click or press a key to start': '麥克風：點擊或按任意鍵啟動',
  'Voice: on': '朗讀：開啟', 'Voice: reading': '朗讀：朗讀中', 'Voice: paused': '朗讀：已暫停', 'Voice: muted': '朗讀：已靜音',
  'Heard: “{h}”': '聽到：「{h}」', 'Heard: —': '聽到：—', '[D] dev · [C] clean': '[D] 開發 · [C] 簡潔',
  'Gesture': '手勢', 'Simulated': '模擬', 'Touch': '觸控', 'System': '系統', 'Design': '設計', 'Language': '語言',
  'Previous design': '上一個設計', 'Next design': '下一個設計', 'Touchless Kitchen': '免觸控廚房', 'Input status': '輸入狀態',
  'Swiss Kitchen Minimal': '瑞士廚房極簡', 'Culinary Editorial Flow': '烹飪雜誌流', 'High-Contrast Accessibility Studio': '高對比無障礙工作室',
  'Swiss Minimal': '瑞士極簡', 'Editorial Flow': '雜誌流', 'Accessibility Studio': '無障礙工作室',
  'Hands-free controls': '免觸控操作', 'Camera preview': '鏡頭預覽',
  '<b>Point</b> to move the orange cursor': '<b>指向</b>：移動橙色游標',
  '<b>Hold still 0.9 s</b> to select <span>(0.6 s for Ingredients)</span>': '<b>停留 0.9 秒</b>：選擇 <span>（材料按鈕 0.6 秒）</span>',
  '<b>Close hand</b> (grab) to select now': '<b>握拳</b>：立即選擇',
  '<b>Swipe left</b> = next step': '<b>向左揮手</b> = 下一步',
  '<b>Swipe right</b> = back / previous': '<b>向右揮手</b> = 返回／上一步',
  '<b>Pinch &amp; move up/down</b> = text size': '<b>捏合並上下移動</b> = 字體大小',
  '<b>Speak</b> any command shown under “Say”': '<b>說出</b>「說」旁列出的英文指令',
  'Camera disabled by ?camera=0 — use mouse or [D] simulation': '已用 ?camera=0 停用鏡頭 — 請用滑鼠或 [D] 模擬',
  'Demo reset — saved recipes cleared': '示範已重設 — 已清除收藏',
  // dev console + walkthroughs
  'Dev &amp; simulation': '開發與模擬', 'Clean [C]': '簡潔 [C]', 'Close [D]': '關閉 [D]', 'Simulate': '模擬', 'Guided walkthroughs': '導覽示範',
  'Status': '狀態', 'Gestures (same path as the camera)': '手勢（與鏡頭相同路徑）', 'Swipe left = next [→]': '向左揮手 = 下一步 [→]',
  'Swipe right = back [←]': '向右揮手 = 返回 [←]', 'Grab hovered [Enter]': '握拳選擇 [Enter]', 'Release': '放開',
  'Pinch up = A+ [+]': '捏合向上 = A+ [+]', 'Pinch down = A− [−]': '捏合向下 = A− [−]', 'Mouse = hand cursor': '滑鼠 = 手部游標',
  'Hide cursor': '隱藏游標',
  '“Mouse = hand cursor”: move the mouse over the tablet and hold still 0.9 s to dwell-select (0.6 s on Ingredients).': '「滑鼠 = 手部游標」：把滑鼠移到平板上並停留 0.9 秒即可選擇（材料按鈕 0.6 秒）。',
  'Voice (same parser as the microphone)': '語音（與麥克風相同的解析器）', 'Type what the cook says…': '輸入廚師說的英文指令…',
  'Simulated voice command': '模擬語音指令', 'Engines': '引擎', 'Mic on/off [V]': '麥克風開／關 [V]', 'Camera start': '啟動鏡頭',
  'Camera stop': '停止鏡頭', 'TTS mute': '朗讀靜音', 'Reset demo': '重設示範', 'Reset clears saved recipes and returns to Home.': '重設會清除收藏並返回主頁。',
  '① Full touchless cooking flow': '① 完整免觸控烹調流程',
  'Dwell a card → voice save → grab Start → swipe steps → Ingredients hot zone → voice timer → pinch text → finish → Exit': '停留選卡 → 語音收藏 → 握拳開始 → 揮手換步 → 材料熱區 → 語音計時 → 捏合調字 → 完成 → 離開',
  '② Step-1 swipe-right boundary': '② 第 1 步向右揮手的邊界',
  'Swipe right on Step 1 stays in Focus and explains; only “Exit” leaves; on Overview swipe right = Home': '在第 1 步向右揮手會留在烹調模式並作說明；只有 “Exit” 才會離開；在概覽頁向右揮手 = 主頁',
  '③ 10-second voice timer': '③ 10 秒語音計時',
  '“Set a timer for 10 seconds” → countdown → ring + spoken alert + pulse (closed loop)': '“Set a timer for 10 seconds” → 倒數 → 鈴聲 + 語音提示 + 閃動（閉環回饋）',
  'Stop walkthrough [Esc]': '停止導覽 [Esc]', 'The console closes while a walkthrough runs; captions appear at the top.': '導覽進行時控制台會關閉，字幕顯示在頂部。',
  'Last result': '上次結果', 'Event log': '事件記錄', 'Walkthrough {id}': '導覽 {id}', 'Stop [Esc]': '停止 [Esc]',
  'Home. Hands are messy, so the cook points at “Fried Rice” and holds still for 0.9 s — the orange ring fills and selects (dwell).': '主頁。雙手沾滿食材，廚師指向「蛋炒飯」並停留 0.9 秒 — 橙色圓環填滿即選中（停留選擇）。',
  'Voice: “Save this recipe”. Edge glow + chime confirm it; the Save button turns to “Saved”.': '語音：“Save this recipe”。邊框發光加提示音確認；「收藏」按鈕變成「已收藏」。',
  'Point at “Start cooking” and close the hand (grab) — selects instantly, no waiting.': '指向「開始烹調」並握拳 — 即時選擇，無需等待。',
  'Swipe left = next step (twice). The step is read aloud each time.': '向左揮手 = 下一步（兩次）。每次都會朗讀該步驟。',
  'Hover the Ingredients hot zone for just 0.6 s — the drawer opens without blocking the step (modeless).': '在「材料」熱區停留 0.6 秒 — 材料面板打開，但不會遮擋步驟（非模態）。',
  'Voice: “Set timer for 5 minutes”. The timer appears top-right and keeps running in every screen.': '語音：“Set timer for 5 minutes”。計時器顯示在右上角，切換畫面亦會繼續運行。',
  'Pinch and move up = bigger text, readable from the worktop.': '捏合並向上移動 = 放大字體，在工作枱前也看得清楚。',
  'Voice: “Close ingredients”, then “Next step” to the end of the recipe.': '語音：“Close ingredients”，然後用 “Next step” 一直做到最後一步。',
  'Recipe complete. Voice: “Exit” returns to the overview (one level up).': '食譜完成。語音 “Exit” 返回概覽（上一層）。',
  'Done — the whole recipe was cooked without touching the screen.': '完成 — 整個食譜由頭到尾都無需觸碰螢幕。',
  'Voice: “Open fried rice”, then “Start cooking” → Step 1 of 8.': '語音：“Open fried rice”，再說 “Start cooking” → 第 1 步／共 8 步。',
  'Swipe right on Step 1. It does NOT leave cooking mode — the badge explains: “Already at step 1 — say Exit”.': '在第 1 步向右揮手，不會離開烹調模式 — 提示會說明：「已在第 1 步 — 說 Exit」。',
  '“Prev” stays visible but disabled (dashed). Grabbing it gives the same explanation instead of silence.': '「上一步」仍然顯示但已停用（虛線）。對它握拳會得到相同說明，而不是毫無反應。',
  'Only an explicit “Exit” leaves cooking mode.': '只有明確說 “Exit” 才會離開烹調模式。',
  'On the Overview, swipe right = Back to Home.': '在概覽頁向右揮手 = 返回主頁。',
  'Done — swipe right means “back” everywhere, but never throws away the cooking position.': '完成 — 向右揮手在任何地方都代表「返回」，但不會丟失烹調進度。',
  'Voice: “Set a timer for 10 seconds”.': '語音：“Set a timer for 10 seconds”。',
  'The countdown runs top-right while cooking continues — “Next step”.': '倒數在右上角進行，烹調繼續 — “Next step”。',
  'Time is up: a ring, a spoken “Timer finished…”, an orange pulse on the timer and the screen edge.': '時間到：鈴聲、語音「計時完成…」，計時器和螢幕邊框亦會閃橙色。',
  'Voice: “Cancel timer” dismisses it.': '語音 “Cancel timer” 即可關閉。',
  'Done — a closed loop: speak → see the countdown → hear and see the alert.': '完成 — 閉環回饋：說出指令 → 看到倒數 → 聽到並看到提示。',
  // Round 2: difficulty, timers, ingredients read-out, error recovery
  'Easy': '簡單', 'Medium': '中等', 'Hard': '困難', 'Difficulty': '難度', 'Easy recipes': '簡單食譜', 'Medium recipes': '中等食譜',
  'Hard recipes': '困難食譜', '{d} · {m} min': '{d} · {m} 分鐘', '{a}–{b} min': '{a}–{b} 分鐘',
  'Timers': '計時器', 'Manage timers': '管理計時器', 'No active timers': '沒有進行中的計時器', 'Check timer': '報時',
  '+1 min': '+1 分鐘', '−1 min': '−1 分鐘', 'Add 1 minute': '加 1 分鐘', 'Remove 1 minute': '減 1 分鐘',
  'Cancel all timers': '取消全部計時器', 'Time left': '剩餘時間', 'Paused': '已暫停', 'Running': '計時中',
  'Read ingredients': '朗讀本步材料', 'Read all ingredients': '朗讀全部材料', 'Ingredients for this step': '此步驟材料',
  'Undo': '復原', 'Undo: {label}': '復原：{label}', 'Did you mean…?': '你是不是想說…？', 'Heard “{h}”': '聽到「{h}」',
  'Pick one': '請選擇一項', 'Confirm': '確認', 'Confirm cancel': '確認取消', 'Keep timers': '保留計時器', 'Cancel': '取消',
  'Not understood': '無法理解', 'Wrong screen for this command': '此畫面不適用這個指令', 'No such dish': '沒有這道菜式',
  'No length heard': '沒有聽到時間長度', 'Nothing heard': '沒有聽到內容', 'Needs confirming': '需要確認',
  'Say an option, “first”, “second”…, or “No”': '說出選項、“first”、“second”…，或說 “No”',
  // Round 2 UI (#R2-2): new Variant 1, shared recovery / timer primitives, dev console
  'Warm Classic Drawer': '暖色經典抽屜', 'Classic Drawer': '經典抽屜', 'New timer': '新增計時',
  // Round 2 UI (#R2-3): Variant 2 "Warm Difficulty Workbench", Variant 3 "Warm Kitchen Dock", timer paging
  'Warm Difficulty Workbench': '暖色難度工作台', 'Difficulty Workbench': '難度工作台',
  'Warm Kitchen Dock': '暖色廚房停泊槽', 'Kitchen Dock': '廚房停泊槽',
  'Previous timers': '上一頁計時器', 'More timers': '下一頁計時器', 'All timers': '全部計時器',
  'Cook by difficulty': '按難度選菜', 'Show all levels': '顯示全部難度', 'Only this level': '只看此級', '{n} dishes': '{n} 道菜',
  'Ticks carry into the cooking drawer': '勾選會帶入烹調時的材料抽屜',
  'Extra large': '特大', 'Cancel all': '取消全部','Dock': '停泊槽', 'Show dock': '展開停泊槽', 'Hide dock': '收起停泊槽', 'Manage': '管理',
  'Ingredient check': '材料核對', '<b>Last command:</b> {label} · can be undone': '<b>上一個指令：</b>{label} · 可復原',
  'Ready — say a command or point and hold': '準備就緒 — 說出指令，或指向並停留',
  'An “Undo: Next step” button appears (V1 bottom bar · V2 top capsule · V3 safety strip). Point at it and close the hand — back to Step 3.': '畫面出現「復原：下一步」按鈕（V1 底部列 · V2 頂部膠囊 · V3 安全帶）。指向它並握拳 — 回到第 3 步。',
  '{a} of {b}': '{a} / {b} 道', 'in this filter': '此篩選', 'No new ingredients for this step': '此步驟沒有新材料',
  'Close timers': '關閉計時器', 'Step controls': '步驟控制', 'Check': '報時',
  '④ Error recovery: Undo, “Did you mean”, confirm': '④ 錯誤恢復：復原、「你是不是想說」、確認',
  'Mis-heard “Next step” → grab Undo · unrecognised “timmy” → grab a suggestion · “Open egg” → pick one · “Cancel all timers” → confirm, then Undo': '誤聽 “Next step” → 握拳復原 · 無法辨識 “timmy” → 握拳選建議 · “Open egg” → 選一項 · “Cancel all timers” → 確認，再復原',
  '⑤ Ingredients + timers while cooking': '⑤ 烹調中查材料＋計時器',
  'Ingredients drawer → read this step aloud → “Set timer” → “Add 1 minute” → “Check timer” → timer panel: new 1 min, pause, cancel': '材料抽屜 → 朗讀本步材料 → “Set timer” → “Add 1 minute” → “Check timer” → 計時器面板：新增 1 分鐘、暫停、取消',
  'Recovery (pending answer)': '恢復（等候回答）',
  'Cooking: Fried Rice, Step 3. The cook says “Next step”, but the microphone also hears it a second time — now on Step 4 by mistake.': '烹調中：蛋炒飯第 3 步。廚師說 “Next step”，但麥克風重複聽到一次 — 誤跳到第 4 步。',
  'The bottom bar offers “Undo: Next step” for 5 s. Point at it and close the hand — back to Step 3.': '底部列在 5 秒內提供「復原：下一步」。指向它並握拳 — 回到第 3 步。',
  'Unrecognised: the mic hears “timmy”. The dashed recovery box shows what was heard, why it failed, and timer suggestions.': '無法辨識：麥克風聽到 “timmy”。虛線恢復框顯示聽到甚麼、失敗原因及計時建議。',
  'Grab suggestion 1 “Set timer for 5 minutes” — it runs at once, no need to repeat the command.': '握拳選建議 1 “Set timer for 5 minutes” — 即時執行，無需重說指令。',
  'Back on Home, “Open egg” matches several dishes: pick one instead of guessing. Hold still on option 2 (dwell).': '回到主頁，“Open egg” 符合多道菜式：由用戶選擇而非亂猜。在選項 2 停留（停留選擇）。',
  'Two timers are running. “Cancel all timers” is high-risk, so it asks first: grab “Confirm cancel”.': '有兩個計時器正在運行。“Cancel all timers” 屬高風險操作，所以先確認：握拳選「確認取消」。',
  'Changed your mind? Say “Undo” — both timers come back with the time they had.': '改變主意？說 “Undo” — 兩個計時器連同剩餘時間一併恢復。',
  'Done — mis-heard, unrecognised and risky commands can all be recovered in one step.': '完成 — 誤聽、無法辨識及高風險指令都可以一步恢復。',
  'Cooking: Fried Rice, Step 3. Hover “Ingredients” for 0.6 s — the drawer highlights what this step needs.': '烹調中：蛋炒飯第 3 步。在「材料」停留 0.6 秒 — 抽屜標示此步驟所需材料。',
  'Grab “Read ingredients”: “Step 3 needs cooked rice, 2 bowls.” — no need to look at the screen.': '握拳選「朗讀本步材料」：「第 3 步需要熟飯 2 碗。」— 無需看螢幕。',
  'Voice: “Set timer for 5 minutes”, then “Add 1 minute” — now 6 minutes.': '語音：“Set timer for 5 minutes”，再說 “Add 1 minute” — 變成 6 分鐘。',
  'Voice: “Check timer” — the time left is spoken aloud.': '語音：“Check timer” — 讀出剩餘時間。',
  'Hold still on “Timers” — the modeless timer panel opens beside the step.': '在「計時器」停留 — 非強制計時面板在步驟旁打開。',
  'In the panel: grab “+ 1 min” to add a second timer, then pause it.': '在面板中：握拳選「+ 1 分鐘」新增第二個計時器，然後暫停它。',
  'Grab “Cancel” on the paused timer — the step timer keeps running.': '在已暫停的計時器上握拳選「取消」— 步驟計時器繼續運行。',
  'Done — ingredients and timers are checked and controlled without leaving the step.': '完成 — 無需離開步驟即可查看材料及控制計時器。',
};

/** Reason codes on state.recovery / UNRECOGNISED → short English text (translate with t()). */
export const RECOVERY_REASON_TEXT = Object.freeze({
  'not-understood': 'Not understood', 'wrong-screen': 'Wrong screen for this command', 'no-dish': 'No such dish',
  'no-duration': 'No length heard', empty: 'Nothing heard', 'ambiguous-open': 'Pick one', 'cancel-all-timers': 'Needs confirming',
});

/** Undo labels (state.undoEntry.label) → 繁體中文. */
export const UNDO_LABEL_ZH = Object.freeze({
  'Open recipe': '打開食譜', 'Go home': '回主頁', 'Start cooking': '開始烹調', 'Exit cooking': '離開烹調模式',
  'Next step': '下一步', 'Previous step': '上一步', 'Back': '返回', 'Save recipe': '收藏食譜', 'Remove from Saved': '從收藏移除',
  'Search': '搜尋', 'Change filter': '更改篩選', 'Open ingredients': '打開材料', 'Close ingredients': '關閉材料',
  'Open timers': '打開計時器', 'Close timers': '關閉計時器', 'Text size': '字體大小', 'Add timer': '新增計時器',
  'Adjust timer': '調整計時器', 'Pause timer': '暫停計時器', 'Resume timer': '繼續計時器', 'Cancel timer': '取消計時器',
  'Cancel all timers': '取消全部計時器', 'Last action': '上一個操作',
});
export const trUndoLabel = (label) => (current === 'zh' ? UNDO_LABEL_ZH[label] ?? label : label);

/** Translate a UI string (English key) and fill {placeholders}. */
export function t(en, params) {
  let s = current === 'zh' && Object.prototype.hasOwnProperty.call(ZH, en) ? ZH[en] : en;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
  return s;
}

// ------------------------------------------------------------------ voice command glosses (cheat sheets)
export const GLOSS = {
  'Open fried rice': '打開蛋炒飯', 'Search egg': '搜尋雞蛋', 'Quick recipes': '快速食譜', 'Saved recipes': '已收藏食譜',
  'Show all': '顯示全部', 'Bigger': '放大字體', 'Start cooking': '開始烹調', 'Save': '收藏', 'Read aloud': '朗讀',
  'Back': '返回', 'Go home': '回主頁', 'Next step': '下一步', 'Go back': '上一步', 'Repeat': '重讀', 'Ingredients': '材料',
  'Set timer for 5 minutes': '計時 5 分鐘', 'Pause': '暫停', 'Resume': '繼續', 'Exit': '離開',
  'Search curry': '搜尋咖哩', 'Open tomato and egg': '打開番茄炒蛋', 'Save this recipe': '收藏此食譜', 'Start the recipe': '開始食譜',
  'Set a timer for 10 seconds': '計時 10 秒', 'Show ingredients': '顯示材料', 'Close ingredients': '關閉材料',
  'Read slower': '放慢朗讀', 'Cancel timer': '取消計時', 'Banana phone': '無效指令測試',
  // Round 2
  'Easy recipes': '簡單食譜', 'Medium recipes': '中等食譜', 'Hard recipes': '困難食譜', 'Read ingredients': '朗讀本步材料',
  'What ingredients for this step': '此步驟要甚麼材料', 'Check timer': '報時', 'How much time left': '還剩多少時間',
  'Add 1 minute': '加 1 分鐘', 'Minus 1 minute': '減 1 分鐘', 'Open timers': '打開計時器', 'Close timers': '關閉計時器',
  'Cancel all timers': '取消全部計時器', 'Undo': '復原', 'Cancel that': '撤銷上一個指令', 'Wrong command': '指令錯了',
  'Confirm': '確認', 'Yes': '是', 'No': '不要', 'Never mind': '算了', 'First': '第一項', 'Second': '第二項', 'Third': '第三項',
  'Open egg': '打開「蛋」（多項符合）',
};
/** Chinese gloss for a spoken command; "Open <Dish>" glosses any recipe name. */
export function gloss(cmd) {
  if (current !== 'zh') return '';
  if (GLOSS[cmd]) return GLOSS[cmd];
  const m = /^Open (.+)$/i.exec(String(cmd ?? ''));
  const r = m && BY_NAME.get(m[1].toLowerCase());
  return r ? `打開${r.nameZh}` : '';
}

/**
 * A recovery option label (state.recovery.options[i].label) in the UI language:
 * dish names → Chinese name, bar buttons (Confirm cancel / Keep timers / Cancel) → t(),
 * spoken suggestions → their gloss. English mode: unchanged.
 */
export function trOption(label) {
  if (current !== 'zh') return label;
  const r = BY_NAME.get(String(label).toLowerCase());
  if (r) return r.nameZh;
  if (Object.prototype.hasOwnProperty.call(ZH, label)) return ZH[label];
  return gloss(label) || label;
}

// ------------------------------------------------------------------ recipes
const BY_NAME = new Map(RECIPES.map((r) => [r.name.toLowerCase(), r]));
/** English dish name → Chinese (zh mode), unchanged otherwise / when unknown. */
export function dishName(en) {
  if (current !== 'zh') return en;
  return BY_NAME.get(String(en).toLowerCase())?.nameZh ?? en;
}

const zhCache = new Map();
/** View copy of a recipe in the current language (English copies keep nameEn too). */
export function localizeRecipe(r) {
  if (!r) return r;
  if (current !== 'zh') return r.nameEn ? r : Object.assign(r, { nameEn: r.name });
  if (zhCache.has(r.id)) return zhCache.get(r.id);
  const ingZh = new Map(r.ingredients.map((i) => [i.name, i.nameZh ?? i.name]));
  const z = {
    ...r,
    name: r.nameZh ?? r.name,
    nameEn: r.name,
    difficulty: r.difficultyZh ?? r.difficulty,
    ingredients: r.ingredients.map((i) => ({ ...i, name: i.nameZh ?? i.name, qty: i.qtyZh ?? i.qty, nameEn: i.name })),
    steps: r.steps.map((s) => ({ ...s, text: s.textZh ?? s.text, ingredients: s.ingredients.map((n) => ingZh.get(n) ?? n) })),
  };
  zhCache.set(r.id, z);
  return z;
}
/** {name, qty} ingredient entry (from derive().stepIngredients) → current language. */
export function localizeIngredient(recipe, ing) {
  if (current !== 'zh' || !recipe) return ing;
  const src = recipe.ingredients.find((i) => i.name === ing.name || i.nameEn === ing.name);
  return src ? { ...ing, name: src.nameZh ?? src.name, qty: src.qtyZh ?? ing.qty } : ing;
}

// ------------------------------------------------------------------ durations / timer labels
/** "5 min 30 s" / "1 h" → "5 分鐘 30 秒" (zh); unchanged in en. */
export function trDuration(s) {
  if (current !== 'zh') return s;
  return String(s).replace(/(\d+)\s*h\b/g, '$1 小時').replace(/(\d+)\s*min\b/g, '$1 分鐘').replace(/(\d+)\s*s\b/g, '$1 秒');
}
/** Timer labels are canonical English ("Fried Rice · Step 3", "2 min timer"); display them in zh. */
export function trLabel(label) {
  if (current !== 'zh') return label;
  let m = /^(.+) · Step (\d+)$/.exec(label);
  if (m) return `${dishName(m[1])} · 第 ${m[2]} 步`;
  m = /^(.+) timer$/i.exec(label);
  if (m) return `${trDuration(m[1])}計時`;
  return trDuration(label);
}

// ------------------------------------------------------------------ feedback messages (state.js + parser hints)
const FILTER_ZH = { all: '全部食譜', easy: '簡單食譜', medium: '中等食譜', hard: '困難食譜', quick: '快速食譜', saved: '已收藏食譜' };
const RATE_ZH = { slow: '慢', fast: '快', normal: '正常' };
/** `"A", "B" or "C"` → `"A"、"B" 或 "C"` (commands stay English). */
const list = (s) => s.replace(/", "/g, '"、"').replace(/" or "/g, '" 或 "').replace(/", or "/g, '" 或 "');

// Ingredient "Name (qty)" → Chinese, looked up across all recipes (name + qty, else name only).
const ING_ZH = new Map();
const ING_NAME_ZH = new Map();
for (const r of RECIPES) {
  for (const i of r.ingredients) {
    ING_ZH.set(`${i.name}|${i.qty}`, [i.nameZh, i.qtyZh]);
    if (!ING_NAME_ZH.has(i.name)) ING_NAME_ZH.set(i.name, i.nameZh);
  }
}
function ingShownZh(item) {
  const m = /^(.*?) \((.*)\)$/.exec(item);
  const [name, qty] = m ? [m[1], m[2]] : [item, ''];
  const hit = ING_ZH.get(`${name}|${qty}`);
  if (hit) return `${hit[0]} ${hit[1]}`;
  return `${ING_NAME_ZH.get(name) ?? name}${qty ? ` ${qty}` : ''}`;
}
/** One "Time left" entry: "4 min 12 s — Label", "30 s (paused) — Label", "done — Label". */
function timeLeftZh(item) {
  let m = /^done — (.+)$/.exec(item);
  if (m) return `${trLabel(m[1])} 已完成`;
  m = /^(.+?)( \(paused\))? — (.+)$/.exec(item);
  if (m) return `${trLabel(m[3])} 尚餘 ${trDuration(m[1])}${m[2] ? '（已暫停）' : ''}`;
  return item;
}

const RULES = [
  // Round 2 (before the generic patterns below)
  [/^Step (\d+) needs: (.+)$/, (m) => `第 ${m[1]} 步需要：${m[2].split(' · ').map(ingShownZh).join('、')}`],
  [/^No new ingredients for this step\. Say (".*") to view the full list\.$/, (m) => `此步驟沒有新材料。說 ${m[1]} 查看完整材料清單。`],
  [/^Time left: (.+)$/, (m) => `剩餘時間：${m[1].split('; ').map(timeLeftZh).join('；')}`],
  [/^No active timers\. Say (".*")\.$/, (m) => `沒有進行中的計時器。說 ${m[1]} 開始計時。`],
  [/^No active timer to adjust\. Say (".*")$/, (m) => `沒有可調整的計時器。說 ${m[1]}`],
  [/^Unknown timer change$/, () => '無法辨認計時調整'],
  [/^(.+) shortened to the 10 s minimum$/, (m) => `「${trLabel(m[1])}」已縮短至最少 10 秒`],
  [/^(.+) is already at the 10 s minimum$/, (m) => `「${trLabel(m[1])}」已是最少 10 秒，不能再減`],
  [/^Added (.+?) to (.+)$/, (m) => `已為「${trLabel(m[2])}」加 ${trDuration(m[1])}`],
  [/^Removed (.+) from Saved$/, (m) => `已從收藏移除${dishName(m[1])}`],
  [/^Removed (.+?) from (.+)$/, (m) => `已為「${trLabel(m[2])}」減 ${trDuration(m[1])}`],
  [/^The timer panel opens in cooking mode$/, () => '計時器面板只在烹調模式中開啟'],
  [/^Timers$/, () => '計時器'],
  [/^Timers closed$/, () => '已關閉計時器'],
  [/^Timers already open$/, () => '計時器已打開'],
  [/^Timers already closed$/, () => '計時器已關閉'],
  [/^Cancel all (\d+) active timers\?$/, (m) => `要取消全部 ${m[1]} 個進行中的計時器嗎？`],
  [/^Undone: (.+)$/, (m) => `已復原：${UNDO_LABEL_ZH[m[1]] ?? m[1]}`],
  [/^Nothing to undo$/, () => '沒有可復原的操作'],
  [/^Multiple dishes match "(.*)" — pick one or say the full name$/, (m) => `有多道菜式符合「${m[1]}」— 請選擇一項，或說出完整菜名`],
  [/^Nothing to confirm$/, () => '沒有需要確認的事項'],
  [/^Nothing to cancel$/, () => '沒有可取消的事項'],
  [/^There is no option (\d+)$/, (m) => `沒有第 ${m[1]} 個選項`],
  [/^Unknown option$/, () => '無法辨認選項'],
  [/^Cancelled — nothing changed$/, () => '已取消 — 沒有任何改動'],
  [/^Showing (easy|medium|hard) recipes$/, (m) => `顯示${FILTER_ZH[m[1]]}`],
  [/^(.+?) needs: (.+)$/, (m) => `${dishName(m[1])}需要：${m[2].split(' · ').map(ingShownZh).join('、')}`],
  // Round 1
  [/^Step (\d+) of (\d+)$/, (m) => `第 ${m[1]} 步／共 ${m[2]} 步`],
  [/^Recipe not found\. (.*)$/, (m) => `找不到食譜。${trMsg(m[1])}`],
  [/^Didn't catch "(.*)"\. (.*)$/s, (m) => `聽不明白「${m[1]}」。${trMsg(m[2])}`],
  [/^Not recognised\. (.*)$/s, (m) => `無法辨認。${trMsg(m[1])}`],
  [/^No dish called "(.*)"\. (.*)$/s, (m) => `沒有名為「${m[1]}」的菜式。${trMsg(m[2])}`],
  [/^Point at a recipe card and grab, or say (".*")$/, (m) => `指向食譜卡並握拳，或說 ${m[1]}`],
  [/^Say ("Start cooking"), or swipe right to go back$/, (m) => `說 ${m[1]}，或向右揮手返回`],
  [/^Say "Search" and a dish, e\.g\. (".*")$/, (m) => `說 "Search" 加菜名，例如 ${m[1]}`],
  [/^Say a length, e\.g\. (".*")$/, (m) => `請說出時間長度，例如 ${m[1]}`],
  [/^Say ("Start cooking") first, then (.*)$/, (m) => `請先說 ${m[1]}，再說 ${list(m[2])}`],
  [/^Say ("Exit") to leave cooking mode first$/, (m) => `請先說 ${m[1]} 離開烹調模式`],
  [/^Say ("Exit") to leave cooking mode before searching$/, (m) => `搜尋前請先說 ${m[1]} 離開烹調模式`],
  [/^Open a recipe and say ("Start cooking") first$/, (m) => `請先打開食譜，再說 ${m[1]}`],
  [/^Open a recipe first, e\.g\. (?:say )?(".*")$/, (m) => `請先打開食譜，例如說 ${m[1]}`],
  [/^Open a recipe first, then say (".*")$/, (m) => `請先打開食譜，再說 ${m[1]}`],
  [/^Open a recipe first$/, () => '請先打開食譜'],
  [/^Say (".*")$/, (m) => `說 ${list(m[1])}`],
  [/^Try (".*")$/, (m) => `試說 ${list(m[1])}`],
  [/^Opened (.+)$/, (m) => `已打開${dishName(m[1])}`],
  [/^Already on Home$/, () => '已在主頁'],
  [/^Home$/, () => '主頁'],
  [/^Already cooking\. Say (".*") to continue$/, (m) => `正在烹調中。說 ${m[1]} 繼續`],
  [/^Not in cooking mode$/, () => '目前不在烹調模式'],
  [/^Back to overview$/, () => '返回概覽'],
  [/^Recipe already complete\. Say (".*") to return to overview$/, (m) => `食譜已完成。說 ${m[1]} 返回概覽`],
  [/^Recipe complete$/, () => '食譜完成'],
  [/^Already at step 1 — say (".*") to return to overview$/, (m) => `已在第 1 步 — 說 ${m[1]} 返回概覽`],
  [/^Unknown swipe direction$/, () => '無法辨認揮手方向'],
  [/^Swipe right to go back, or say (".*")$/, (m) => `向右揮手返回，或說 ${m[1]}`],
  [/^Swipes work inside a recipe\. Point at a card and grab to open it$/, () => '揮手只在食譜內有效。指向食譜卡並握拳即可打開'],
  [/^(.+) is already saved$/, (m) => `${dishName(m[1])}已在收藏中`],
  [/^(.+) is not in Saved$/, (m) => `${dishName(m[1])}不在收藏中`],
  [/^Removed (.+) from Saved$/, (m) => `已從收藏移除${dishName(m[1])}`],
  [/^Saved (.+)$/, (m) => `已收藏${dishName(m[1])}`],
  [/^Showing all recipes$/, () => '顯示全部食譜'],
  [/^No recipes match "(.*)"\. Try (".*")$/, (m) => `沒有符合「${m[1]}」的食譜。試說 ${m[2]}`],
  [/^(\d+) recipes? match "(.*)"$/, (m) => `${m[1]} 個食譜符合「${m[2]}」`],
  [/^Unknown filter$/, () => '無法辨認篩選條件'],
  [/^Already showing (all|easy|medium|hard|quick|saved)$/, (m) => `已在顯示${FILTER_ZH[m[1]]}`],
  [/^Showing quick recipes \(15 min or less\)$/, () => '顯示快速食譜（15 分鐘或以內）'],
  [/^Showing saved recipes$/, () => '顯示已收藏食譜'],
  [/^Ingredients already open$/, () => '材料清單已打開'],
  [/^Ingredients already closed$/, () => '材料清單已關閉'],
  [/^Ingredients$/, () => '材料'],
  [/^Ingredients closed$/, () => '已關閉材料清單'],
  [/^Unknown text size$/, () => '無法辨認字體大小'],
  [/^Text is already at the largest size$/, () => '字體已是最大'],
  [/^Text is already at the smallest size$/, () => '字體已是最小'],
  [/^Text size unchanged$/, () => '字體大小不變'],
  [/^Text size (\d+)%$/, (m) => `字體大小 ${m[1]}%`],
  [/^Timer length not understood\. Try (".*")$/, (m) => `聽不明白計時長度。試說 ${m[1]}`],
  [/^Timer needs the current time$/, () => '計時器需要目前時間'],
  [/^Timer set: (.+?) — (.+)$/, (m) => `已設定計時：${trDuration(m[1])} — ${trLabel(m[2])}`],
  [/^Timer finished: (.+)$/, (m) => `計時完成：${trLabel(m[1])}`],
  [/^No running timer to pause$/, () => '沒有正在運行的計時器'],
  [/^No paused timer to resume$/, () => '沒有已暫停的計時器'],
  [/^No timer to cancel$/, () => '沒有可取消的計時器'],
  [/^Timer paused$/, () => '計時器已暫停'],
  [/^Timer resumed$/, () => '計時器已繼續'],
  [/^Timer cancelled$/, () => '計時器已取消'],
  [/^(\d+) timers paused$/, (m) => `已暫停 ${m[1]} 個計時器`],
  [/^(\d+) timers resumed$/, (m) => `已繼續 ${m[1]} 個計時器`],
  [/^(\d+) timers cancelled$/, (m) => `已取消 ${m[1]} 個計時器`],
  [/^Voice is muted\. Say (".*") to hear steps$/, (m) => `語音已靜音。說 ${m[1]} 收聽步驟`],
  [/^Voice is muted\. Say (".*") first$/, (m) => `語音已靜音。請先說 ${m[1]}`],
  [/^Voice is muted$/, () => '語音已靜音'],
  [/^Nothing to read here\. Open a recipe first$/, () => '這裡沒有可朗讀的內容。請先打開食譜'],
  [/^Nothing is being read$/, () => '目前沒有朗讀'],
  [/^Reading paused$/, () => '朗讀已暫停'],
  [/^Reading resumed$/, () => '繼續朗讀'],
  [/^Reading$/, () => '朗讀中'],
  [/^Repeating$/, () => '重新朗讀'],
  [/^Already reading$/, () => '正在朗讀'],
  [/^Stopped reading$/, () => '已停止朗讀'],
  [/^Voice on$/, () => '語音已開啟'],
  [/^Voice muted$/, () => '語音已靜音'],
  [/^Unknown reading speed$/, () => '無法辨認朗讀速度'],
  [/^Reading speed unchanged$/, () => '朗讀速度不變'],
  [/^Reading speed: (slow|fast|normal)$/, (m) => `朗讀速度：${RATE_ZH[m[1]]}`],
  [/^Demo reset$/, () => '示範已重設'],
  [/^Demo reset — saved recipes cleared$/, () => '示範已重設 — 已清除收藏'],
];

/** Translate one feedback message (zh mode). Unknown text is returned unchanged (English). */
export function trMsg(message) {
  const s = String(message ?? '');
  if (current !== 'zh') return s;
  for (const [re, fn] of RULES) {
    const m = re.exec(s);
    if (m) return fn(m);
  }
  return s;
}

// ------------------------------------------------------------------ speech (state.js `speak` effects)
/**
 * Chinese text for a `speak` effect, or null if there is no translation.
 * `recipe` = the current recipe (raw RECIPES entry) for step text lookup.
 */
export function speechZh(text, recipe) {
  const s = String(text ?? '');
  let m = /^Step (\d+) of (\d+)\. ([\s\S]*)$/.exec(s);
  if (m) {
    const step = recipe?.steps?.[Number(m[1]) - 1];
    return `第 ${m[1]} 步，共 ${m[2]} 步。${step?.textZh ?? m[3]}`;
  }
  m = /^Recipe complete\. Enjoy your (.+?)! Say "Exit" to return to the overview\.$/.exec(s);
  if (m) return `食譜完成。請享用${zhDish(m[1])}！說 Exit 返回概覽。`;
  m = /^Recipe complete\. Enjoy your (.+?)!$/.exec(s);
  if (m) return `食譜完成。請享用${zhDish(m[1])}！`;
  m = /^(.+)\. (\d+) minutes, (\d+) servings\. Say "Start cooking" to begin\.$/.exec(s);
  if (m) return `${zhDish(m[1])}。${m[2]} 分鐘，${m[3]} 人份。說 Start cooking 開始。`;
  m = /^Timer finished for (.+)$/.exec(s);
  if (m) return `計時完成：${zhLabel(m[1])}。`;
  // Round 2
  m = /^Undone\. Back to step (\d+)\.$/.exec(s);
  if (m) return `已復原。回到第 ${m[1]} 步。`;
  m = /^Undone: (.+)\.$/.exec(s);
  if (m) return `已復原：${UNDO_LABEL_ZH[m[1]] ?? m[1]}。`;
  m = /^Step (\d+) needs .+\.$/.exec(s);
  if (m) {
    const step = recipe?.steps?.[Number(m[1]) - 1];
    if (!step) return null;
    const items = step.ingredients.map((n) => recipe.ingredients.find((i) => i.name === n)).filter(Boolean);
    return `第 ${m[1]} 步需要：${items.map((i) => `${i.nameZh} ${i.qtyZh}`).join('、')}。`;
  }
  if (/^No new ingredients for this step\./.test(s)) return '此步驟沒有新材料。說 Ingredients 查看完整材料清單。';
  m = /^(.+?) needs .+\.$/.exec(s);
  if (m && recipe && recipe.name === m[1]) {
    return `${recipe.nameZh}需要：${recipe.ingredients.map((i) => `${i.nameZh} ${i.qtyZh}`).join('、')}。`;
  }
  if (/^No active timers\./.test(s)) return '沒有進行中的計時器。說 Set timer for 5 minutes 開始計時。';
  m = /^Cancel all (\d+) active timers\?/.exec(s);
  if (m) return `要取消全部 ${m[1]} 個進行中的計時器嗎？請說 Confirm 確認，或說 No 保留。`;
  m = /^Did you mean (.+)\?$/.exec(s);
  if (m) {
    const names = m[1].split(/, | or /).map(zhDish);
    return `你是指${names.slice(0, -1).join('、')}還是${names[names.length - 1]}？`;
  }
  // timer check: "4 minutes 12 seconds left on <label>[, paused]." / "<label> is finished." (one sentence per timer)
  const sentences = s.split(/(?<=\.)\s+/);
  const zh = sentences.map((x) => {
    let t = /^(.+?) left on (.+?)(, paused)?\.$/.exec(x);
    if (t && /^\d/.test(t[1])) return `${zhLabel(t[2])}尚餘 ${spokenZh(t[1])}${t[3] ? '，已暫停' : ''}。`;
    t = /^(.+) is finished\.$/.exec(x);
    if (t) return `${zhLabel(t[1])}已完成。`;
    return null;
  });
  if (zh.every(Boolean)) return zh.join('');
  return null;
}
const spokenZh = (d) => d.replace(/(\d+) hours?/g, '$1 小時').replace(/(\d+) minutes?/g, '$1 分鐘').replace(/(\d+) seconds?/g, '$1 秒').replace(/\s+/g, ' ').trim();
const zhDish = (en) => BY_NAME.get(String(en).toLowerCase())?.nameZh ?? en;
function zhLabel(label) {
  const prev = current;
  current = 'zh';
  try { return trLabel(label); } finally { current = prev; }
}
