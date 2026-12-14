@echo off
setlocal
set "PYTHONW=%~dp0ComfyUI_windows_portable\python_embeded\pythonw.exe"
if not exist "%PYTHONW%" goto missing
if not exist "%~dp0ComfyUI_windows_portable\ComfyUI\main.py" goto missing
start "" "%PYTHONW%" -s "%~dp0watch-comfyui.py"
exit /b %errorlevel%
:missing
echo Yuuri-EDA portable runtime was not found. Run Setup-Yuuri-EDA.bat first.
exit /b 1
