@echo off
rem Mo Gemini CLI de dang nhap Google (chon "Sign in with Google"). Dang nhap xong go /quit.
rem Gemini CLI duoc cai tu app Claude nen co the nam trong AppData ao cua goi Claude (LocalCache\Roaming\npm).
set "GEM=%APPDATA%\npm\gemini.cmd"
if not exist "%GEM%" for /d %%P in ("%LOCALAPPDATA%\Packages\Claude_*") do if exist "%%P\LocalCache\Roaming\npm\gemini.cmd" set "GEM=%%P\LocalCache\Roaming\npm\gemini.cmd"
if not exist "%GEM%" (
  echo Khong tim thay Gemini CLI. Cai bang: npm install -g @google/gemini-cli
  pause
  exit /b 1
)
for %%D in ("%GEM%") do set "PATH=C:\Program Files\nodejs;%%~dpD;%PATH%"
cd /d "%~dp0.."
call "%GEM%"
