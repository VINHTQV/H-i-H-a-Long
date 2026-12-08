@echo off
cd /d "%~dp0"
rem h11: mo ca hai nhom. Nhom Cong ty chay an o cong 8766; bang dang chay roi thi ban moi tu thoat.
start "Hoi quan - Cong ty" /min cmd /c "set HOIQUAN_WS=congty&& python server.py"
start "" http://127.0.0.1:8765
rem 07/12: ghi ro nhom; khong ghi thi server theo config.local.json (co the la congty) va bang Freelance khong len.
set HOIQUAN_WS=freelance
python server.py
