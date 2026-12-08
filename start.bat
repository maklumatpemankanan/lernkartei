@echo off
title Lernkartei
cd /d "%~dp0"
py -3 --version >nul 2>&1 && goto usepy
python --version >nul 2>&1 && goto usepython
echo Python 3 wurde nicht gefunden.
echo Bitte von https://www.python.org/downloads/ installieren
echo und dabei "Add python.exe to PATH" ankreuzen.
pause
exit /b 1
:usepy
py -3 server.py %*
goto end
:usepython
python server.py %*
:end
if errorlevel 1 pause
