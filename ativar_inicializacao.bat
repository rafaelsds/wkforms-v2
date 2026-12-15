@echo off
REM Ativa a inicializacao automatica do servico junto com o Windows (executar como administrador).
REM Cria a tarefa agendada "weKnow wkforms-v2" (roda como SYSTEM, 1 minuto apos o boot,
REM sem limite de tempo e sem restricao de bateria) e ja inicia o servico.
REM A saida do servico fica em wkforms.log, na pasta do projeto.
set "TAREFA=weKnow wkforms-v2"
set "XML=%TEMP%\wkforms_tarefa.xml"

net session >nul 2>&1
if errorlevel 1 (
    echo Execute como ADMINISTRADOR: clique com o botao direito e escolha "Executar como administrador".
    pause
    exit /b 1
)

sc query "wkforms-v2" >nul 2>&1
if not errorlevel 1 (
    echo O servico do Windows "wkforms-v2" esta instalado ^(instalar_servico.bat^).
    echo Use so um dos dois: rode o remover_servico.bat antes de ativar a tarefa agendada.
    pause
    exit /b 1
)

call "%~dp0dir_python.bat" || exit /b 1

"%PYTHON_PATH%" -s "%~dp0server.py" --xml-tarefa "%XML%"
if errorlevel 1 (
    echo ERRO ao gerar a configuracao da tarefa.
    pause
    exit /b 1
)

REM para uma execucao anterior antes de recriar a tarefa
schtasks /End /TN "%TAREFA%" >nul 2>&1
schtasks /Create /TN "%TAREFA%" /XML "%XML%" /RU SYSTEM /F
if errorlevel 1 (
    echo ERRO ao criar a tarefa agendada.
    del "%XML%" >nul 2>&1
    pause
    exit /b 1
)
del "%XML%" >nul 2>&1

schtasks /Run /TN "%TAREFA%"
echo.
echo Inicializacao automatica ativada. O servico sobe 1 minuto apos cada boot.
echo Log do servico: "%~dp0wkforms.log"
pause
