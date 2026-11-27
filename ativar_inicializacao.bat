@echo off
REM Ativa a inicializacao automatica do servico junto com o Windows (executar como administrador)
call "%~dp0dir_python.bat" || exit /b 1
schtasks /Create /TN "weKnow wkforms-v2" /SC ONSTART /RU SYSTEM /RL HIGHEST /F /TR "\"%PYTHON_PATH%\" \"%~dp0server.py\""
schtasks /Run /TN "weKnow wkforms-v2"
pause
