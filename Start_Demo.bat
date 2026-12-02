@echo off
setlocal
REM ===================================================================
REM  CS3483 Touchless Kitchen Interface - one-click demo launcher
REM
REM  Why a local server? Chrome blocks camera + microphone (and ES module
REM  scripts) for pages opened as file://. Serving the folder on
REM  http://localhost makes the browser treat it as a secure origin, so
REM  getUserMedia (webcam) and speech recognition (mic) are allowed.
REM
REM  Close the "CS3483 Demo Server" window to stop the server.
REM ===================================================================

cd /d "%~dp0"
set "PORT=8765"
set "URL=http://localhost:%PORT%/index.html"

REM --- find Python: "python" first, then the "py" launcher -------------
set "PY="
python --version >nul 2>&1 && set "PY=python"
if not defined PY (
  py --version >nul 2>&1 && set "PY=py"
)
if not defined PY (
  echo [ERROR] Python was not found. Install Python 3 from https://www.python.org/
  echo         and tick "Add python.exe to PATH", then run this file again.
  pause
  exit /b 1
)

REM --- start the static file server in its own window -------------------
echo Starting local server with %PY% on port %PORT% ...
start "CS3483 Demo Server" %PY% -m http.server %PORT%

REM --- wait about 1.5 s for the server to come up -----------------------
powershell -NoProfile -Command "Start-Sleep -Milliseconds 1500" >nul 2>&1 || ping -n 3 127.0.0.1 >nul

REM --- open Chrome (best support for Web Speech API), else default browser
set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined CHROME (
  start "" "%CHROME%" "%URL%"
) else (
  start chrome "%URL%" 2>nul || start "" "%URL%"
)

echo.
echo Demo opened at %URL%
echo If the page is blank, check the "CS3483 Demo Server" window for errors
echo (for example: port %PORT% already in use by an earlier server window).
echo When Chrome asks, click "Allow" for camera and microphone.
echo.
echo The app starts in English. Use the EN / Chinese toggle in the side column, or add ?lang=zh to the URL.
echo Keys: [D] developer / simulation console   [C] clean screenshot mode.
echo No webcam or mic? Press [D] and use the simulated gestures and typed voice commands.
endlocal
