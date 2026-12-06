@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cai dat Hoi quan
echo ==============================================
echo   CAI DAT BANG HOI QUAN (Claude - Codex - Gemini)
echo ==============================================
echo.

rem 1. Python
python --version >nul 2>&1
if errorlevel 1 (
  echo [X] Chua co Python. Cai Python 3 tu python.org, nho tick "Add python.exe to PATH", roi chay lai file nay.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('python --version') do echo [OK] %%v

rem 2. Thu muc rieng cua tung thanh vien
for %%a in (claude codex gemini) do (
  if not exist "agents\%%a\bao_cao" mkdir "agents\%%a\bao_cao"
  if not exist "agents\%%a\nhap" mkdir "agents\%%a\nhap"
  if not exist "agents\%%a\GHI_NHO.md" echo # Ghi nho cua %%a> "agents\%%a\GHI_NHO.md"
)
if not exist "notes" mkdir "notes"
if not exist ".cowork" mkdir ".cowork"
echo [OK] Thu muc agents, notes, .cowork

rem 3. Khong gian lam viec cua may nay
if exist "config.local.json" (
  echo [OK] Da co config.local.json, giu nguyen.
) else (
  choice /c CF /m "May nay la may Cong ty (C) hay may Freelance o nha (F)"
  if errorlevel 2 (
    > config.local.json echo {"khong_gian": "freelance"}
  ) else (
    > config.local.json echo {"khong_gian": "congty"}
  )
  echo [OK] Da ghi config.local.json
)

rem 4. Loi tat tren Desktop
powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Hoi quan.lnk')); $s.TargetPath='%~dp0Mo_quan_ly.bat'; $s.WorkingDirectory='%~dp0'; $s.Save()" >nul 2>&1
if errorlevel 1 (echo [!] Khong tao duoc loi tat Desktop, mo bang Mo_quan_ly.bat) else (echo [OK] Loi tat "Hoi quan" tren Desktop)

rem 5. Kiem tra cac AI
python -c "import server as s; print('[OK] Codex: ' + s.CODEX if s.CODEX else '[!] Chua thay Codex: cai app Codex hoac codex CLI roi dang nhap'); print('[OK] Gemini qua Antigravity' if s.find_antigravity() else '[!] Chua thay Antigravity: cai app Antigravity roi dang nhap')"
echo [i] Claude: mo Claude desktop app, tab Code, chon thu muc nay.

echo.
echo Xong. Mo bang bang loi tat "Hoi quan" tren Desktop (hoac Mo_quan_ly.bat).
echo Dang nhap cac app AI la viec cua ban, bo cai khong nhap mat khau.
pause
