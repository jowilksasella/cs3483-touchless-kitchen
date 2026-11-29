CS3483 Touchless Kitchen Interface — How to run / 執行方法
=========================================================

[繁體中文]
1. 雙擊 Start_Demo.bat。
   - 它會在此資料夾啟動本地伺服器（python -m http.server 8765），
     再以 Chrome 開啟 http://localhost:8765/index.html。
   - 請勿直接雙擊 html 檔：以 file:// 開啟時，Chrome 會封鎖鏡頭和咪高峰。
   - 需要已安裝 Python 3（安裝時勾選 "Add python.exe to PATH"）。
2. Chrome 彈出提示時，選「允許」鏡頭 (camera) 和咪高峰 (microphone)。
   - 語音指令使用英文，例如 "Next step"、"Set timer for 5 minutes"、"Exit"。
3. 切換設計版本：在網址加上 ?variant=1 / ?variant=2 / ?variant=3，
   或使用畫面底部的版本切換器 (switcher)。
   - 鍵盤 [D]：開關開發者主控台 (dev console)。
   - 鍵盤 [C]：乾淨截圖模式 (clean screenshot mode)，隱藏所有除錯元素。
   - 沒有鏡頭／咪高峰的組員：使用畫面上的模擬面板 (simulation panel)，
     按按鈕模擬手勢和語音。

[English]
1. Double-click Start_Demo.bat.
   - It starts a local server in this folder (python -m http.server 8765)
     and opens Chrome at http://localhost:8765/index.html.
   - Do not open the html files directly: file:// blocks camera and mic.
   - Requires Python 3 ("Add python.exe to PATH" ticked when installing).
2. When Chrome asks, click "Allow" for camera and microphone.
   - Voice commands are in English, e.g. "Next step",
     "Set timer for 5 minutes", "Exit".
3. Switch design variants with ?variant=1 / ?variant=2 / ?variant=3 in the URL,
   or use the switcher at the bottom of the screen.
   - Key [D]: toggle the developer console.
   - Key [C]: clean screenshot mode (hides all debug UI).
   - No camera or mic? Use the on-screen simulation panel to trigger
     gestures and voice commands with buttons.

Note / 注意
- V0 只有佔位頁 (placeholder)；app.html 於 V1 加入，正式 index.html 和
  版本切換器於 V2 加入。
- V0 ships a placeholder page only; app.html arrives in V1, the real
  index.html and the variant switcher arrive in V2.
- Stop the server: close the "CS3483 Demo Server" window.
  停止伺服器：關閉 "CS3483 Demo Server" 視窗。
