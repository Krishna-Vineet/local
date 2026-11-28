@echo off
rem For the Windows ZIP distribution or running from source; NSIS runs it automatically.
"%~dp0VC_redist.x64.exe" /install /passive /norestart
set "result=%errorlevel%"
if "%result%"=="0" exit /b 0
if "%result%"=="1638" exit /b 0
if "%result%"=="3010" (
  echo Runtime installed. Restart Windows before using the camera.
  exit /b 0
)
echo Visual C++ runtime setup failed with code %result%.
exit /b %result%
