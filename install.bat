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

echo ======================================
echo  Instalando duckdb em "%LIB_DIR%"
echo ======================================
"%PYTHON_PATH%" -m pip install --upgrade --no-warn-script-location --target "%LIB_DIR%" duckdb
if errorlevel 1 (
    echo.
    echo ERRO na instalacao do duckdb. Verifique a conexao com a internet e se esta como administrador.
    pause
    exit /b 1
)

echo.
echo Verificando (ignorando pacotes do usuario, como o servico faria):
"%PYTHON_PATH%" -s -c "import sys; sys.path.insert(0, r'%LIB_DIR%'); import duckdb; print('duckdb', duckdb.__version__, 'em', duckdb.__file__)"
if errorlevel 1 (
    echo ERRO: o duckdb foi instalado mas nao carregou. Veja a mensagem acima.
    pause
    exit /b 1
)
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
echo.
echo Instalacao concluida. Para rodar como servico do Windows, execute o instalar_servico.bat como administrador.
pause
