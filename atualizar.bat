@echo off
REM Atualiza o wkforms-v2 para a versao mais nova do GitHub.
REM   1) para o servico e desativa a inicializacao automatica
REM   2) atualiza o codigo (git pull, ou download do ZIP se nao houver Git)
REM   3) pergunta se deseja ativar a inicializacao de novo e iniciar o servico
REM Nao altera config.json nem as pastas formularios, dados, backup e lib.
setlocal EnableExtensions
set "TAREFA=weKnow wkforms-v2"
set "URL_ZIP=https://github.com/rafaelsds/wkforms-v2/archive/refs/heads/main.zip"

REM --- precisa de administrador ---
net session >nul 2>&1
if errorlevel 1 (
    echo ======================================
    echo  Execute como ADMINISTRADOR:
    echo  clique com o botao direito no atualizar.bat
    echo  e escolha "Executar como administrador".
    echo ======================================
    pause
    exit /b 1
)

REM --- roda a partir de uma copia no TEMP, pois a atualizacao sobrescreve este arquivo ---
if /i not "%~1"=="--copia" (
    copy /y "%~f0" "%TEMP%\wkforms_atualizar.bat" >nul
    "%TEMP%\wkforms_atualizar.bat" --copia "%~dp0."
)
set "PROJ=%~f2"
title Atualizar wkforms-v2
cd /d "%PROJ%" || (echo ERRO: pasta "%PROJ%" nao encontrada. & pause & exit /b 1)

call :versao VERSAO_ANTES
echo ======================================
echo  Atualizar wkforms-v2
echo  Pasta : %PROJ%
echo  Versao atual: %VERSAO_ANTES%
echo ======================================
echo.

REM --- 1) parar o servico e desativar a inicializacao automatica ---
schtasks /Query /TN "%TAREFA%" >nul 2>&1
if errorlevel 1 (
    echo Inicializacao automatica nao estava ativa.
) else (
    schtasks /End /TN "%TAREFA%" >nul 2>&1
    schtasks /Delete /TN "%TAREFA%" /F >nul
    echo Servico parado e inicializacao automatica desativada.
)

REM se ainda houver algo escutando na porta (ex.: start.bat aberto), oferece encerrar
set "PORTA="
for /f "tokens=2 delims=:, " %%P in ('findstr /c:"\"porta\"" config.json') do set "PORTA=%%P"
if not defined PORTA set "PORTA=5600"
ping -n 3 127.0.0.1 >nul
set "PID="
for /f "tokens=5" %%A in ('netstat -ano ^| findstr /r /c:":%PORTA% .*LISTENING"') do set "PID=%%A"
if defined PID (
    echo.
    echo O servico ainda esta rodando na porta %PORTA% ^(processo %PID%, provavelmente o start.bat^).
    choice /C SN /M "Encerrar esse processo para atualizar"
    if not errorlevel 2 (
        taskkill /PID %PID% /F >nul && echo Processo encerrado.
        ping -n 3 127.0.0.1 >nul
    ) else (
        echo Continuando sem encerrar. Reinicie o servico depois para carregar a versao nova.
    )
)
echo.

REM --- 2) atualizar o codigo ---
set "ATUALIZADO="
if exist "%PROJ%\.git" (
    where git >nul 2>&1 && call :via_git
)
if not defined ATUALIZADO call :via_zip
if not defined ATUALIZADO (
    echo.
    echo ERRO: nao foi possivel atualizar. Nada foi alterado no servico.
    goto :perguntar
)

call :versao VERSAO_DEPOIS
echo.
echo ======================================
echo  Atualizado: %VERSAO_ANTES% -^> %VERSAO_DEPOIS%
echo ======================================
echo Depois de iniciar o servico, de Ctrl+F5 na tela do weKnow para carregar o JS novo.

REM --- 3) reativar a inicializacao automatica ---
:perguntar
echo.
choice /C SN /M "Deseja ativar a inicializacao automatica e iniciar o servico agora"
if errorlevel 2 (
    echo.
    echo Inicializacao automatica NAO ativada. Para iniciar, use o start.bat ou o ativar_inicializacao.bat.
    goto :fim
)
call "%PROJ%\dir_python.bat" || goto :fim
schtasks /Create /TN "%TAREFA%" /SC ONSTART /RU SYSTEM /RL HIGHEST /F /TR "\"%PYTHON_PATH%\" \"%PROJ%\server.py\"" >nul
if errorlevel 1 (
    echo ERRO ao criar a tarefa agendada.
    goto :fim
)
schtasks /Run /TN "%TAREFA%" >nul
echo Inicializacao automatica ativada e servico iniciado (porta %PORTA%).

:fim
echo.
pause
exit /b 0


REM ===== atualiza com git pull (mantem o config.json local) =====
:via_git
echo Atualizando com Git...
copy /y "config.json" "%TEMP%\wkforms_config.json" >nul
git -c safe.directory=* checkout -- config.json >nul 2>&1
git -c safe.directory=* pull --ff-only
set "ERRO_GIT=%errorlevel%"
copy /y "%TEMP%\wkforms_config.json" "config.json" >nul
if "%ERRO_GIT%"=="0" (
    set "ATUALIZADO=1"
) else (
    echo Git falhou; tentando pelo download do ZIP.
)
exit /b 0


REM ===== atualiza baixando o ZIP do GitHub =====
:via_zip
set "TMPD=%TEMP%\wkforms_atualizacao"
if exist "%TMPD%" rd /s /q "%TMPD%"
mkdir "%TMPD%"
set "CURL=%SystemRoot%\System32\curl.exe"
set "TAR=%SystemRoot%\System32\tar.exe"
if not exist "%CURL%" set "CURL="
if not exist "%TAR%" set "CURL="
if not defined CURL (
    echo ERRO: curl.exe/tar.exe nao encontrados ^(Windows antigo^). Atualize pelos passos manuais do README.
    exit /b 0
)
echo Baixando %URL_ZIP%
"%CURL%" -fsSL -o "%TMPD%\wkforms.zip" "%URL_ZIP%"
if errorlevel 1 (
    echo ERRO no download. Verifique a conexao com a internet.
    exit /b 0
)
"%TAR%" -xf "%TMPD%\wkforms.zip" -C "%TMPD%"
if errorlevel 1 (
    echo ERRO ao extrair o ZIP.
    exit /b 0
)
if not exist "%TMPD%\wkforms-v2-main\server.py" (
    echo ERRO: o ZIP baixado nao tem o server.py.
    exit /b 0
)
echo Copiando arquivos...
robocopy "%TMPD%\wkforms-v2-main" "%PROJ%" /E /XD formularios dados backup lib .git /XF config.json /NFL /NDL /NJH /NJS /NP
if errorlevel 8 (
    echo ERRO ao copiar os arquivos ^(robocopy^).
    exit /b 0
)
rd /s /q "%TMPD%"
set "ATUALIZADO=1"
exit /b 0


REM ===== le o VERSAO do server.py =====
:versao
set "%1=?"
for /f "tokens=2 delims== " %%V in ('findstr /b /c:"VERSAO" "%PROJ%\server.py"') do set "%1=%%~V"
exit /b 0
