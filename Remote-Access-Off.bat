@echo off
"%~dp0ComfyUI_windows_portable\python_embeded\python.exe" -s "%~dp0remote-access\remote-control.py" off
set "RESULT=%errorlevel%"
pause
exit /b %RESULT%
