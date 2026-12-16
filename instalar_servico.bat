@echo off
REM Instala o wkforms-v2 como SERVICO do Windows (executar como administrador).
REM Usa o WinSW (wkforms-servico.exe, https://github.com/winsw/winsw, licenca MIT).
REM   - sobe junto com o Windows, sem precisar de login (inicio automatico atrasado)
REM   - reinicia sozinho se o processo cair
REM   - log em log\wkforms-servico.out.log / .err.log (pasta log do projeto)
REM Remove a tarefa agendada das versoes antigas (ativar_inicializacao.bat), se existir.
REM Pode ser rodado de novo a qualquer momento (ex.: apos atualizar): recria o servico.
setlocal
set "SERVICO=wkforms-v2"
set "TAREFA=weKnow wkforms-v2"
set "WINSW=%~dp0wkforms-servico.exe"

net session >nul 2>&1
if errorlevel 1 (
    echo Execute como ADMINISTRADOR: clique com o botao direito e escolha "Executar como administrador".
    pause
    exit /b 1
)
if not exist "%WINSW%" (
    echo ERRO: "%WINSW%" nao encontrado. Baixe o projeto de novo.
    pause
    exit /b 1
)
call "%~dp0dir_python.bat" || exit /b 1

REM remove a tarefa agendada (se existir), para nao rodar duas copias na mesma porta
schtasks /Query /TN "%TAREFA%" >nul 2>&1
if not errorlevel 1 (
    schtasks /End /TN "%TAREFA%" >nul 2>&1
    schtasks /Delete /TN "%TAREFA%" /F >nul
    echo Tarefa agendada "%TAREFA%" removida.
)

REM se o servico ja existe, remove para recriar com a configuracao atual
sc query "%SERVICO%" >nul 2>&1
if not errorlevel 1 (
    echo Recriando o servico "%SERVICO%"...
    "%WINSW%" stopwait >nul 2>&1
    "%WINSW%" uninstall
    REM espera o Windows terminar de remover (ate ~20 s)
    for /l %%N in (1,1,10) do (
        sc query "%SERVICO%" >nul 2>&1 && ping -n 3 127.0.0.1 >nul
    )
)

"%PYTHON_PATH%" -s "%~dp0server.py" --xml-servico "%~dp0wkforms-servico.xml"
if errorlevel 1 (
    echo ERRO ao gerar a configuracao do servico.
    pause
    exit /b 1
)

"%WINSW%" install
if errorlevel 1 (
    echo ERRO ao instalar o servico. Se o services.msc estiver aberto, feche-o e tente de novo.
    pause
    exit /b 1
)
"%WINSW%" start
if errorlevel 1 (
    echo ERRO ao iniciar o servico. Veja log\wkforms-servico.err.log e log\wkforms-servico.wrapper.log.
    echo Se o start.bat estiver aberto, feche-o: ele ocupa a mesma porta.
    pause
    exit /b 1
)
echo.
echo Servico "%SERVICO%" instalado e iniciado. Ele sobe junto com o Windows.
echo Para gerenciar: services.msc ^(weKnow - wkforms-v2^). Para remover: remover_servico.bat
pause
