@echo off
REM Instala as dependencias do wkforms-v2 (duckdb) DENTRO da pasta do projeto: <projeto>\lib
REM Assim o servico enxerga o duckdb seja qual for o usuario que o executa (SYSTEM, servico do Windows, outro login).
REM Execute como ADMINISTRADOR quando o projeto estiver em C:\Program Files.
REM Opcional: install.bat "<pasta do Apache>\conf" se o Apache do weKnow nao estiver em ..\Apache ou ..\*\Apache.
call "%~dp0dir_python.bat" || exit /b 1
set "LIB_DIR=%~dp0lib"

net session >nul 2>&1
if errorlevel 1 (
    echo.
    echo AVISO: nao esta rodando como administrador.
    echo Se a pasta do projeto estiver em "C:\Program Files", a instalacao pode falhar.
    echo Clique com o botao direito no install.bat e escolha "Executar como administrador".
    echo.
)

REM O servico em execucao prende o lib\_duckdb.pyd e o pip nao consegue substitui-lo:
REM para o servico durante a instalacao e liga de novo no final.
set "SERVICO_PARADO="
sc query wkforms-v2 2>nul | find "RUNNING" >nul
if not errorlevel 1 (
    echo Parando o servico wkforms-v2 para liberar a pasta lib...
    net stop wkforms-v2 >nul 2>&1
    if not errorlevel 1 set "SERVICO_PARADO=1"
)

echo ======================================
echo  Instalando duckdb em "%LIB_DIR%"
echo ======================================
set "PIP_FALHOU="
"%PYTHON_PATH%" -m pip install --upgrade --no-warn-script-location --target "%LIB_DIR%" duckdb
if errorlevel 1 set "PIP_FALHOU=1"

echo.
echo Verificando (ignorando pacotes do usuario, como o servico faria):
"%PYTHON_PATH%" -s -c "import sys; sys.path.insert(0, r'%LIB_DIR%'); import duckdb; print('duckdb', duckdb.__version__, 'em', duckdb.__file__)"
if errorlevel 1 goto :duckdb_erro
if defined PIP_FALHOU (
    echo.
    echo AVISO: o pip nao conseguiu instalar/atualizar o duckdb (veja a mensagem acima^),
    echo mas o duckdb que ja estava na pasta lib carrega normalmente. Seguindo a instalacao.
    echo Se o erro foi "Acesso negado", algum programa esta usando a pasta lib: pare o servico
    echo wkforms-v2 ^(e o start.bat, se estiver aberto^) e rode o install.bat de novo para atualizar.
)
goto :duckdb_ok

:duckdb_erro
echo.
if defined PIP_FALHOU (
    echo ERRO na instalacao do duckdb e ele nao carrega. Verifique a conexao com a internet,
    echo se esta como administrador e se nenhum programa esta usando a pasta lib ^(start.bat aberto^).
) else (
    echo ERRO: o duckdb foi instalado mas nao carregou. Veja a mensagem acima.
)
call :religar_servico
pause
exit /b 1

:duckdb_ok
echo.
echo ======================================
echo  Ajustando url_publica do config.json
echo  (se estiver com localhost, troca pelo IP desta maquina)
echo ======================================
"%PYTHON_PATH%" -s "%~dp0server.py" --configurar-url
echo.
echo ======================================
echo  Apache do weKnow: copiando httpd_wkforms.conf para Apache\conf
echo  e conferindo o Include no httpd.conf
echo ======================================
"%PYTHON_PATH%" -s "%~dp0server.py" --configurar-apache "%~1"
call :religar_servico
echo.
echo Instalacao concluida. Para rodar como servico do Windows, execute o instalar_servico.bat como administrador.
pause
exit /b 0

:religar_servico
if defined SERVICO_PARADO (
    echo.
    echo Iniciando de novo o servico wkforms-v2...
    net start wkforms-v2
    set "SERVICO_PARADO="
)
exit /b 0
