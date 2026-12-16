@echo off
REM Para e remove o servico do Windows criado pelo instalar_servico.bat (executar como administrador).
setlocal
set "SERVICO=wkforms-v2"
set "WINSW=%~dp0wkforms-servico.exe"

net session >nul 2>&1
if errorlevel 1 (
    echo Execute como ADMINISTRADOR: clique com o botao direito e escolha "Executar como administrador".
    pause
    exit /b 1
)
sc query "%SERVICO%" >nul 2>&1
if errorlevel 1 (
    echo O servico "%SERVICO%" nao esta instalado.
    pause
    exit /b 0
)
if exist "%WINSW%" if exist "%~dp0wkforms-servico.xml" (
    "%WINSW%" stopwait
    "%WINSW%" uninstall
    goto :fim
)
REM sem o WinSW/XML na pasta, remove direto pelo Windows
sc stop "%SERVICO%" >nul 2>&1
ping -n 3 127.0.0.1 >nul
sc delete "%SERVICO%"

:fim
echo.
echo Servico "%SERVICO%" removido.
pause
