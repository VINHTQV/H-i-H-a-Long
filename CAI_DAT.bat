@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Cai dat Hoi quan
echo ==============================================
echo   CAI DAT BANG HOI QUAN (Claude - Codex - Gemini)
echo ==============================================
echo.

rem 1. Python (thieu thi hoi co cai bang winget khong)
python --version >nul 2>&1
if errorlevel 1 (
  echo [X] Chua co Python.
  where winget >nul 2>&1
  if errorlevel 1 (
    echo     Cai Python 3 tu python.org, tick "Add python.exe to PATH", roi chay lai file nay.
    pause
    exit /b 1
  )
  choice /c YN /m "Cai Python 3.12 bang winget ngay bay gio"
  if errorlevel 2 (
    echo     Cai Python 3 tu python.org roi chay lai file nay.
    pause
    exit /b 1
  )
  winget install -e --id Python.Python.3.12 --accept-package-agreements
  echo     Cai xong: DONG cua so nay, mo lai CAI_DAT.bat de PATH nhan Python.
  pause
  exit /b 0
)
for /f "delims=" %%v in ('python --version') do echo [OK] %%v

rem 2. Thu muc: thanh vien, so ghi chep, du lieu hai nhom (h11), sao luu (h3)
for %%a in (claude codex gemini) do (
  if not exist "agents\%%a\bao_cao" mkdir "agents\%%a\bao_cao"
  if not exist "agents\%%a\nhap" mkdir "agents\%%a\nhap"
  if not exist "agents\%%a\GHI_NHO.md" echo # Ghi nho cua %%a> "agents\%%a\GHI_NHO.md"
)
for %%d in (notes .cowork data\freelance data\congty backups) do if not exist "%%d" mkdir "%%d"
echo [OK] Thu muc agents, notes, .cowork, data\freelance, data\congty, backups

rem 3. Nhom chinh cua may nay (du lieu cu o goc quanly se chuyen vao nhom nay)
if exist "config.local.json" (
  echo [OK] Da co config.local.json, giu nguyen.
) else (
  choice /c FC /m "Nhom chinh cua may nay: Freelance (F) hay Cong ty (C)"
  if errorlevel 2 (
    > config.local.json echo {"khong_gian": "congty"}
  ) else (
    > config.local.json echo {"khong_gian": "freelance"}
  )
  echo [OK] Da ghi config.local.json. Them "chu_hoi", "gioi_thieu" vao day neu doi nguoi dung.
)

rem 4. Hook cho Claude Code: nap so ghi chep moi phien (duong dan tuong doi, khong viet cung o dia)
if not exist ".claude" mkdir ".claude"
if exist ".claude\settings.json" (
  echo [OK] Da co .claude\settings.json, giu nguyen.
) else (
  > ".claude\settings.json" echo {"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "python \"$CLAUDE_PROJECT_DIR/nap_so.py\"", "statusMessage": "Nap so quyet dinh, bai hoc, tien do"}]}]}}
  echo [OK] Tao .claude\settings.json: Claude nap so ghi chep khi mo phien
)

rem 5. Loi tat tren Desktop
powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Hoi quan.lnk')); $s.TargetPath='%~dp0Mo_quan_ly.bat'; $s.WorkingDirectory='%~dp0'; $s.Save()" >nul 2>&1
if errorlevel 1 (echo [!] Khong tao duoc loi tat Desktop, mo bang Mo_quan_ly.bat) else (echo [OK] Loi tat "Hoi quan" tren Desktop)

rem 6. Kiem tra may (giong man Kiem tra may tren bang)
echo.
python server.py --kiem-tra

echo.
echo Viec ban tu lam (bo cai khong nhap mat khau):
echo   - Dang nhap app Codex (ChatGPT), app Google Antigravity (Google), Claude desktop app.
echo   - Mo phien Claude truc theo notes\luu_tru\BAN_GIAO_DOI_TAI_KHOAN.md (neu dung phien truc).
echo   - Chuyen may: giai nen file sao luu (thu muc backups\) vao thu muc quanly truoc khi mo bang.
echo.
echo Xong. Mo bang bang loi tat "Hoi quan" tren Desktop (hoac Mo_quan_ly.bat): mo ca hai nhom.
pause
