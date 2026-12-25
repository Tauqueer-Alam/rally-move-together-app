@echo off
setlocal
cd /d "%~dp0"
set "ENGINE="
set "RUNTIME="
if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\selected-framework" set /p RUNTIME=<"%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\selected-framework"
if exist "%RUNTIME%\dependencies\node\bin\node.exe" set "ENGINE=%RUNTIME%\dependencies\node\bin\node.exe"
if not defined ENGINE for %%I in (node.exe) do set "ENGINE=%%~$PATH:I"
if not defined ENGINE (
  echo Install Node.js 24 or newer to run live squads.
  pause
  exit /b 1
)
set "HOST=127.0.0.1"
set "PORT=4173"
echo Keep this window open. Visit http://127.0.0.1:4173 in a browser.
"%ENGINE%" server.mjs
if errorlevel 1 pause
