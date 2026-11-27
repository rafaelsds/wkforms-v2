@echo off
REM Remove a inicializacao automatica do servico junto com o Windows (executar como administrador)
REM Para o servico se estiver rodando pela tarefa e apaga a tarefa agendada.
set "TAREFA=weKnow wkforms-v2"

schtasks /Query /TN "%TAREFA%" >nul 2>&1
if errorlevel 1 (
    echo A tarefa "%TAREFA%" nao existe. A inicializacao automatica ja esta desativada.
    pause
    exit /b 0
)

schtasks /End /TN "%TAREFA%" >nul 2>&1
schtasks /Delete /TN "%TAREFA%" /F
if errorlevel 1 (
    echo ERRO ao remover a tarefa. Execute este arquivo como administrador.
    pause
    exit /b 1
)
echo Inicializacao automatica desativada.
pause
