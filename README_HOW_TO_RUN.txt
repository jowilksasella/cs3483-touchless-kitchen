CS3483 Touchless Kitchen Interface — How to run / 執行方法
=========================================================

[English]
A. Recommended: run it locally with Start_Demo.bat (webcam + microphone)
1. On Windows, double-click Start_Demo.bat in this folder.
   - It starts a small local server (python tools\demo_server.py --port 8765) in a window called
     "CS3483 Demo Server" and opens Chrome at http://localhost:8765/index.html.
   - localhost counts as a secure origin, so Chrome allows the webcam (hand gestures)
     and the microphone (voice commands). Do NOT open index.html by double-clicking:
     file:// blocks camera, mic and the app's modules.
   - Requires Python 3 ("Add python.exe to PATH" ticked when installing).
   - The hand model (ml5 handPose) downloads once from the internet the first time.
   - Stop the server: close the "CS3483 Demo Server" window.
2. When Chrome asks, click "Allow" for camera and microphone, then click once or press any key
   (this unlocks sound and starts listening).
3. The app opens in English. Switch "EN / 中文" at the top of the side column
   (or add ?lang=zh / ?lang=en to the URL; the choice is remembered in this browser).
   - Voice commands are always spoken in English, e.g. "Next step", "Repeat",
     "Read ingredients", "Set timer for 5 minutes", "Undo", "Exit".
     The bar at the bottom of each screen lists the main commands; Chinese mode adds a short gloss.
   - Chinese mode reads steps in Cantonese (demo server) or with an installed Chinese voice
     (zh-HK > zh-TW > zh-CN) if available.
4. Keys:
   - [D]  developer / simulation console: simulated swipe / dwell-select / pinch, typed voice commands
          (same parser as the mic), guided walkthroughs 1-5, status, reset.
   - [C]  clean screenshot mode: hides the debug UI, the language toggle and the gesture legend.
   - Arrow keys = swipe, Enter = select hovered, +/- = text size, V = voice on/off.
   - No webcam or mic? Use [D]; the mouse and touch also work.

B. Quick online test: GitHub Pages (no download needed)
   https://jowilksasella.github.io/cs3483-touchless-kitchen/
   Open in desktop Chrome (HTTPS, so camera and mic also work). Same app, same keys.
   Natural English (Emma) and Hong Kong Cantonese (HiuGaai) voices play instantly from the
   built-in static voice pack (assets/tts/) with zero setup; dynamic timer readouts use tier 3.

C. Natural reading voices (4 tiers, chosen automatically)
   0. Built-in pre-synthesised static voice pack (assets/tts/manifest.json: en-US Emma /
      zh-HK HiuGaai, 338 clips) - instant zero-latency playback locally AND on GitHub Pages.
   1. Doubao-Seed-TTS-3.0 (Volcengine, optional) - for dynamic utterances when VOLC_API_KEY
      is set in .env and TTS_PROVIDER=auto/doubao.
   2. edge-tts Microsoft neural voices (Emma / HiuGaai) - for dynamic utterances via demo_server.py.
   3. The browser's own voice (most natural installed voice; Google / "Online (Natural)" preferred).
   If a tier fails, the next one reads that step. Press [D] > Status to see "backend".
   Add a Doubao key (optional): copy .env.example to .env in this folder, paste the key after
   VOLC_API_KEY= (from the Volcengine speech / Doubao voice console, https://console.volcengine.com/),
   save. The running server picks it up automatically. .env is git-ignored: never share or commit it.

[繁體中文]
A. 建議：用 Start_Demo.bat 在本機執行（可用網絡攝影機 + 咪高峰）
1. 在 Windows 雙擊本資料夾內的 Start_Demo.bat。
   - 它會在「CS3483 Demo Server」視窗啟動本機伺服器（python tools\demo_server.py --port 8765），
     並用 Chrome 打開 http://localhost:8765/index.html。
   - localhost 屬安全來源，Chrome 才會允許鏡頭（手勢）與咪高峰（語音）。
     請勿直接雙擊 index.html（file:// 會封鎖鏡頭、咪高峰與程式模組）。
   - 需要已安裝 Python 3（安裝時剔選 "Add python.exe to PATH"）。
   - 手部模型 (ml5 handPose) 第一次需要上網下載。
   - 停止伺服器：關閉「CS3483 Demo Server」視窗。
2. Chrome 詢問時，按「允許」鏡頭及咪高峰，然後點一下畫面或按任意鍵（啟用聲音及開始聆聽）。
3. 介面預設英文；可在側欄頂部「EN / 中文」切換（或在網址加 ?lang=zh / ?lang=en，瀏覽器會記住選擇）。
   - 語音指令一律以英文說出，例如 "Next step"、"Repeat"、"Read ingredients"、
     "Set timer for 5 minutes"、"Undo"、"Exit"；每頁底部列出主要指令，中文模式附中文解釋。
   - 中文模式經本機伺服器以粵語朗讀；否則如電腦已安裝中文語音（粵語 zh-HK > 台灣 zh-TW > 普通話 zh-CN）亦會以中文朗讀。
4. 按鍵：
   - [D] 開發者／模擬控制台：模擬揮手／停留選擇／捏合、輸入語音指令（與咪高峰同一解析器）、
         導覽示範 1-5、狀態、重設。
   - [C] 乾淨截圖模式：隱藏除錯介面、語言切換及手勢說明。
   - 方向鍵 = 揮手，Enter = 選擇游標目標，+/- = 字體大小，V = 開關語音。
   - 沒有鏡頭或咪高峰？用 [D] 模擬面板；滑鼠及觸控亦可操作。

B. 快速網上試用：GitHub Pages（毋須下載）
   https://jowilksasella.github.io/cs3483-touchless-kitchen/
   用桌面版 Chrome 打開（HTTPS，鏡頭及咪高峰同樣可用）；功能與按鍵相同。
   已內建 338 條預合成靜態語音包（英文 Emma／香港粵語曉佳 HiuGaai，assets/tts/），
   打開即刻零延遲秒播自然女聲，無須安裝任何程式。

C. 自然朗讀語音（四層，自動選擇）
   0. 內建預合成靜態語音包（assets/tts/manifest.json：英文 Emma／香港粵語曉佳 HiuGaai）——
      本機及 GitHub Pages 均即時秒播，並以瀏覽器原生倍速調速。
   1. 豆包 Doubao-Seed-TTS-3.0（火山引擎，可選）：於 .env 填入 API Key 並設 TTS_PROVIDER=auto 時供動態語句使用。
   2. edge-tts 微軟神經語音（Emma／曉佳 HiuGaai）：經 demo_server.py 供動態倒數報時使用。
   3. 瀏覽器內置語音（自動選最自然的；優先 Google／"Online (Natural)" 語音）。
   某一層失敗時，由下一層朗讀該步驟。按 [D] > Status 可見 "backend"。
   加入豆包 Key（可選）：把 .env.example 複製為本資料夾內的 .env，在 VOLC_API_KEY= 後貼上
   Key（於火山引擎 speech／豆包語音控制台取得：https://console.volcengine.com/），儲存即可，
   伺服器會自動重新讀取。.env 已被 git 忽略，切勿分享或提交。
