@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-Yuuri-EDA.ps1" %*
set "INSTALL_EXIT=%ERRORLEVEL%"
if not "%INSTALL_EXIT%"=="0" echo Yuuri-EDA setup failed. Review the error above.
echo.
if "%~1"=="" pause
exit /b %INSTALL_EXIT%
