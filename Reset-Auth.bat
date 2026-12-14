@echo off
setlocal
set "LOCKS=%~dp0ComfyUI_windows_portable\ComfyUI\custom_nodes\local_mobile_editor\data\auth-config.json"
if not exist "%LOCKS%" (
  echo Yuuri-EDA has no portable lock settings to reset.
  pause
  exit /b 0
)
choice /M "Reset Yuuri-EDA password and token locks for this portable install"
if errorlevel 2 exit /b 0
if not errorlevel 1 exit /b 1
del /q "%LOCKS%"
if exist "%LOCKS%" (
  echo Could not reset the lock settings.
  pause
  exit /b 1
)
echo Portable lock settings reset. The access token and library were preserved.
pause
