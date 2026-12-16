@echo off
title wkforms-v2
call "%~dp0dir_python.bat" || exit /b 1
cd /d "%~dp0"
"%PYTHON_PATH%" "%~dp0server.py"
pause
