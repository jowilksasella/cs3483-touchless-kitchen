CS3483 Touchless Kitchen Interface — How to run / 執行方法
=========================================================

【連結】https://jowilksasella.github.io/cs3483-touchless-kitchen/

[繁體中文]
A. 網上示範（建議）
1. 用電腦版 Chrome 打開上面的連結（GitHub Pages，已是 HTTPS，鏡頭和麥克風可以使用）。
2. 連結直接打開「暖色經典抽屜」(Warm Classic Drawer) 原型。介面預設為英文；右上角側欄的「EN / 中文」可切換語言。
3. Chrome 彈出提示時，選「允許」鏡頭 (camera) 和麥克風 (microphone)，再點擊一下畫面或按任意鍵。
   - 語音指令使用英文，例如 "Next step"、"Set timer for 5 minutes"、"Exit"；
     畫面上「說」旁會列出可用指令及中文解釋。
   - 朗讀 (TTS)：中文模式會用電腦已安裝的中文語音（粵語 zh-HK > 台灣 zh-TW > 普通話 zh-CN）；
     沒有中文語音時會改為英文朗讀。
4. 語言亦可在網址加 ?lang=zh 或 ?lang=en（舊連結 app.html 會自動轉到 index.html）。
   - 鍵盤 [D]：開關開發者／模擬主控台 (dev console)。
   - 鍵盤 [C]：簡潔截圖模式 (clean screenshot mode)，隱藏所有除錯元素（包括語言切換及手勢說明）。
   - 沒有鏡頭／麥克風：用 [D] 模擬面板按按鈕模擬手勢和語音；滑鼠亦可直接點擊。

B. 離線備用（沒有網絡時）
1. 下載整個資料夾，在 Windows 雙擊 Start_Demo.bat。
   - 它會在此資料夾啟動本地伺服器（python -m http.server 8765），
     再以 Chrome 開啟 http://localhost:8765/index.html。
   - 請勿直接雙擊 html 檔：以 file:// 開啟時，Chrome 會封鎖鏡頭和麥克風。
   - 需要已安裝 Python 3（安裝時勾選 "Add python.exe to PATH"）。
   - 停止伺服器：關閉 "CS3483 Demo Server" 視窗。
   - 注意：手部模型 (ml5 handPose) 第一次仍需要網絡下載；離線時請用 [D] 模擬面板。

[English]
A. Online demo (recommended)
1. Open the link above in desktop Chrome (GitHub Pages is HTTPS, so camera and mic work).
2. The link opens the "Warm Classic Drawer" prototype directly. The UI defaults to English;
   switch "EN / 中文" at the top right of the side column.
3. When Chrome asks, click "Allow" for camera and microphone, then click once or press any key.
   - Voice commands are in English, e.g. "Next step", "Set timer for 5 minutes", "Exit".
   - TTS in Chinese mode uses an installed Chinese voice (zh-HK > zh-TW > zh-CN),
     otherwise it reads the English text.
4. Language can also be set with ?lang=zh or ?lang=en (old app.html links redirect to index.html).
   - Key [D]: toggle the developer / simulation console.
   - Key [C]: clean screenshot mode (hides all debug UI, the language toggle and the gesture legend).
   - No camera or mic? Use the [D] simulation panel; the mouse also works.

B. Offline fallback
1. Download the folder and double-click Start_Demo.bat on Windows.
   - It starts a local server in this folder (python -m http.server 8765)
     and opens Chrome at http://localhost:8765/index.html.
   - Do not open the html files directly: file:// blocks camera and mic.
   - Requires Python 3 ("Add python.exe to PATH" ticked when installing).
   - Stop the server: close the "CS3483 Demo Server" window.
   - The hand model (ml5 handPose) still downloads from the internet the first time;
     offline, use the [D] simulation panel.
