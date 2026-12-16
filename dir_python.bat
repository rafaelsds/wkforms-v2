@echo off
REM Define o Python usado pelo servico (variavel PYTHON_PATH).
REM Ordem de busca:
REM   1) pasta "Python" um nivel acima do wkforms (ex.: C:\Program Files\weKnow\Python)
REM   2) caminho fixo abaixo (PYTHON_PADRAO)
REM   3) python disponivel no PATH do Windows

set "PYTHON_PADRAO=C:\Program Files\weKnow\Python\python.exe"
set "PYTHON_PATH="

REM 1) pasta acima do wkforms (%~dp0 = pasta deste .bat, com "\" no final)
for %%I in ("%~dp0..\Python\python.exe") do set "PYTHON_RELATIVO=%%~fI"
if exist "%PYTHON_RELATIVO%" (
    set "PYTHON_PATH=%PYTHON_RELATIVO%"
    goto :encontrado
)

REM 2) caminho fixo
if exist "%PYTHON_PADRAO%" (
    set "PYTHON_PATH=%PYTHON_PADRAO%"
    goto :encontrado
)

REM 3) python do PATH
for /f "delims=" %%P in ('where python 2^>nul') do (
    set "PYTHON_PATH=%%P"
    goto :encontrado
)

echo ======================================
echo ERRO: Python nao encontrado.
echo   Procurado em: "%PYTHON_RELATIVO%"
echo                 "%PYTHON_PADRAO%"
echo                 e no PATH do Windows.
echo   Ajuste a variavel PYTHON_PADRAO no arquivo dir_python.bat
echo ======================================
pause
exit /b 1

:encontrado
echo ======================================
echo PYTHON: "%PYTHON_PATH%"
echo ======================================
exit /b 0
