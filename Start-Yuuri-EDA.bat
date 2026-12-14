@echo off
setlocal
set "PYTHON=%~dp0ComfyUI_windows_portable\python_embeded\python.exe"
if not exist "%PYTHON%" goto missing
if not exist "%~dp0ComfyUI_windows_portable\ComfyUI\main.py" goto missing
"%PYTHON%" -s "%~dp0open-comfyui.py" %*
set "RESULT=%errorlevel%"
if not "%RESULT%"=="0" pause
exit /b %RESULT%
:missing
echo Yuuri-EDA portable runtime was not found. Run Setup-Yuuri-EDA.bat first.
pause
exit /b 1
