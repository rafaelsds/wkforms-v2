# wkforms-v2

Cadastro de formulários e registro de informações para o **weKnow**. As telas rodam num `iframe` dentro do painel do weKnow, e um serviço Python grava os arquivos no servidor.

**Versão atual: 2.5.0** (definida em `VERSAO` no `server.py`; aparece discreta abaixo do título das telas e em `/api/status`).

```
weKnow (painel DuckDB)                     Servidor
┌──────────────────────────────┐          ┌──────────────────────────────────────────┐
│ SELECT '<iframe src=...>'    │  iframe  │ server.py  (porta 5600)                  │
│   ┌────────────────────────┐ │ ───────► │  ├─ web/            páginas HTML/JS/CSS  │
│   │ form.html / registro   │ │  fetch   │  ├─ formularios/    <id>.json  (config)  │
│   └────────────────────────┘ │ ───────► │  ├─ dados/          <id>.csv   (dados)   │
└──────────────────────────────┘   /api   │  └─ backup/         cópias automáticas   │
                                          └──────────────────────────────────────────┘
```

As páginas são servidas **pelo próprio serviço Python**, e o weKnow só exibe o `iframe`. Assim:
- não é preciso copiar JS/CSS para `server/www/data` do weKnow;
- a CSP do Apache do weKnow (`script-src`, `unsafe-eval`, `connect-src`) não interfere, porque a página do iframe tem origem própria. Basta que `frame-src` permita a URL do serviço (o padrão do weKnow já é `frame-src *`).

## Instalação

1. Coloque o projeto em `C:\Program Files\weKnow\wkforms-v2` (ao lado de Client, Server...). Escolha uma das opções, abrindo o **PowerShell como administrador**:

   **a) Sem Git (baixa o ZIP do GitHub):**
   ```powershell
   cd "C:\Program Files\weKnow"
   [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
   Invoke-WebRequest -UseBasicParsing "https://github.com/rafaelsds/wkforms-v2/archive/refs/heads/main.zip" -OutFile wkforms.zip
   Expand-Archive wkforms.zip -DestinationPath .
   Rename-Item wkforms-v2-main wkforms-v2
   Remove-Item wkforms.zip
   ```

   **b) Com Git instalado (facilita atualizar depois com `git pull`):**
   ```powershell
   cd "C:\Program Files\weKnow"
   git clone https://github.com/rafaelsds/wkforms-v2.git
   ```

   **c) Manualmente:** copie a pasta `wkforms-v2` de outra máquina (ou do ZIP baixado pelo navegador em *Code → Download ZIP*) para `C:\Program Files\weKnow\`. Se baixou pelo navegador, libere os arquivos com `Get-ChildItem "C:\Program Files\weKnow\wkforms-v2" -Recurse | Unblock-File`.
2. Rode o `install.bat` **como administrador**. Ele localiza o Python, instala o `duckdb` dentro do projeto (pasta `lib\`, que o serviço carrega independente do usuário que o executa) e, se o `url_publica` do `config.json` estiver com `localhost`, troca pelo IP desta máquina. Se os usuários acessam o servidor por nome ou outro IP, ajuste o `url_publica` à mão.
   - Para conferir: abra `http://<servidor>:5600/api/status`. O item `duckdb` mostra a versão e a pasta carregada, ou o erro real; `python` e `usuario` mostram com qual Python e usuário o serviço está rodando. O console do `start.bat` também mostra isso ao iniciar.
3. Rode o `start.bat` para testar o serviço numa janela. Para subir junto com o Windows, escolha **uma** das opções abaixo (as duas usam a mesma porta, por isso cada script remove a outra ou avisa):
   - **a) Serviço do Windows (recomendado):** rode `instalar_servico.bat` como administrador. Para desfazer, `remover_servico.bat`.
     - Usa o [WinSW](https://github.com/winsw/winsw) (`wkforms-servico.exe`, licença MIT, já incluído no projeto) para rodar o `server.py` como o serviço **weKnow wkforms-v2** (`services.msc`).
     - Sobe com o Windows sem precisar de login (início automático atrasado) e **reinicia sozinho se o processo cair** (10 s, 30 s e 60 s).
     - A configuração é gerada na instalação em `wkforms-servico.xml`, com o Python e a pasta desta máquina. Se trocar o Python ou mover a pasta, rode o `instalar_servico.bat` de novo.
     - Log em `wkforms-servico.out.log` (início e acessos), `wkforms-servico.err.log` (erros) e `wkforms-servico.wrapper.log` (o próprio WinSW), na pasta do projeto, com rotação a cada 5 MB.
     - Para conferir: `sc query wkforms-v2`.
   - **b) Tarefa agendada:** rode `ativar_inicializacao.bat` como administrador. Para desfazer, `desativar_inicializacao.bat`.
     - Cria a tarefa "weKnow wkforms-v2", que roda como `SYSTEM` **1 minuto após o boot** (também sem login), sem limite de tempo e também na bateria, e já inicia o serviço.
     - Se o processo cair depois de rodando, a tarefa **não** o sobe de novo; só no próximo boot.
     - A saída do serviço vai para `wkforms.log`, na pasta do projeto. Ao passar de 5 MB, vira `wkforms.log.1`.
     - Para conferir: `schtasks /Query /TN "weKnow wkforms-v2" /V /FO LIST`.
   - Nas duas, se a rede ainda não estiver pronta, o serviço tenta abrir a porta de novo por até 2 minutos.
4. Libere a porta no firewall do servidor (ex.: `5600/TCP`).
5. No weKnow, importe o arquivo `wkdata\5.2.240.wkdata` para criar os painéis de exemplo, na pasta **WK Forms v2**:
   - **1 - Geração de Fórmulario**: tela de cadastro de formulários;
   - **2 - Cadastro Setor**: tela de registros do cadastro de setores;
   - **3 - Cadastro Meta Setor**: tela de registros das metas por setor.

   Os SQLs desses painéis também estão na pasta `sql/` (`01_cadastro_formulario.sql`, `02_registros.sql` e `03_consultar_dados.sql`, este com um exemplo de leitura dos CSVs em outros painéis).

> **HTTPS:** se o weKnow for acessado por `https://`, o navegador bloqueia um iframe `http://` (conteúdo misto). Nesse caso, publique o serviço atrás do Apache com HTTPS (proxy reverso) e ajuste `url_publica`.

### config.json

| chave | padrão | descrição |
|---|---|---|
| `host` / `porta` | `0.0.0.0` / `5600` | onde o serviço escuta (IPv4 e IPv6) |
| `url_publica` | `http://localhost:5600` | URL usada no `src` do iframe (lida pelos SQLs do weKnow) |
| `altura_iframe` | `calc(100vh - 110px)` | altura do iframe no weKnow para painéis **sem** barra de filtros: a altura da janela menos o cabeçalho e o rodapé do weKnow (ajuste os px se sobrar ou faltar espaço) |
| `altura_iframe_filtros` | `calc(100vh - 160px)` | altura do iframe para painéis **com** a barra horizontal de filtros (desconta também essa barra). Usada no `sql/02_registros.sql` |
| `dir_formularios`, `dir_dados`, `dir_backup` | pastas locais | podem ser caminhos absolutos |
| `dir_duckdb` | `../duckdb` | pasta onde o weKnow gera as bases `.duckdb` dos metadados (`C:\Program Files\weKnow\duckdb`), lida pelo **Id do metadado** |
| `csv_delimitador` / `csv_encoding` | `;` / `utf-8-sig` | formato do CSV (abre direto no Excel) |
| `backups_por_arquivo` | `20` | quantas cópias antigas manter por formulário |
| `permitir_sql` | `true` | habilita as fontes SQL (DuckDB) nos campos |

## Atualização

Atualiza só o código. O `config.json` (com a `url_publica` do cliente) e as pastas `formularios`, `dados`, `backup` e `lib` não são alterados.

**Com Git** (instalado pela opção *b*): pare o serviço, rode `git pull` na pasta `C:\Program Files\weKnow\wkforms-v2` e suba o serviço de novo.

**Sem Git**, no **PowerShell como administrador** (se o serviço estiver aberto pelo `start.bat`, feche a janela dele antes):

1. Pare o serviço, baixe e copie a versão nova, e suba o serviço de novo:
   ```powershell
   $servico = Get-Service wkforms-v2 -ErrorAction SilentlyContinue
   if ($servico) { Stop-Service wkforms-v2 } else { schtasks /End /TN "weKnow wkforms-v2" }
   cd "C:\Program Files\weKnow"
   [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
   Invoke-WebRequest -UseBasicParsing "https://github.com/rafaelsds/wkforms-v2/archive/refs/heads/main.zip" -OutFile wkforms.zip
   Expand-Archive wkforms.zip -DestinationPath wkforms-novo -Force
   robocopy wkforms-novo\wkforms-v2-main wkforms-v2 /E /XD formularios dados backup lib /XF config.json
   Remove-Item wkforms.zip, wkforms-novo -Recurse -Force
   if ($servico) { Start-Service wkforms-v2 } else { & ".\wkforms-v2\ativar_inicializacao.bat" }
   ```
   - Se o serviço do Windows estiver instalado, ele é parado e iniciado de novo. Senão, o `schtasks /End` para a tarefa agendada (se ela não existir, só mostra um erro, e o script continua).
   - O `robocopy` só sobrescreve e acrescenta arquivos; nada que exista só no cliente é apagado.
   - Sem o serviço do Windows, o `ativar_inicializacao.bat` recria a tarefa agendada e já sobe o serviço. No fim, ele pede uma tecla para fechar.
   - Para trocar a tarefa agendada pelo serviço do Windows, rode depois o `instalar_servico.bat` como administrador.
2. Confira a versão em `http://<servidor>:5600/api/status` e dê **Ctrl+F5** na tela do weKnow para carregar o JS novo.

Chaves novas do `config.json` não precisam ser copiadas: o `server.py` tem valores padrão para elas. Só rode o `install.bat` de novo se a versão nova pedir outro pacote Python.

## Telas

| URL | O que faz |
|---|---|
| `/form.html` | cadastro de formulários (`?id=` abre um existente) |
| `/registro.html?id=<id>` | lista/edição dos registros do formulário |
| `/` | lista de formulários (útil para testes) |

### Cadastro de formulário (`form.html`)
- **Id**: gerado automaticamente ao salvar no padrão `AAAAMMDDHHMMSS` (ex.: `20261127143005`), não editável. Vira o nome dos arquivos (`formularios/<id>.json` e `dados/<id>.csv`).
- **Abrir formulário**: lista pesquisável (digite parte da descrição).
- **Duplicar**: habilitado com um formulário aberto; cria um novo formulário (novo id) com a mesma configuração e a descrição "(cópia)". Os registros não são copiados.
- **Chaves únicas**: combinações de campos que não podem se repetir entre os registros (ex.: `DT_REFERENCIA` + `CD_BANCO` + `NR_CONTA`). Clique em **+ Chave única** e marque os campos. Dá para ter mais de uma chave. Ao salvar os registros, as linhas repetidas ficam destacadas e o servidor também recusa a gravação (linhas com todos os campos da chave vazios são ignoradas).
- **Campos**: ordem, título, nome do campo CSV (gerado a partir do título), tipo input, tipo dado, largura px (da coluna na tela de registros) e obrigatório.
- **Definições** (⚙ em cada campo):
  - **Opções da lista** (tipo input *Lista*):
    - *Lista fixa*: uma por linha, `1=Setor A`;
    - *Outro formulário*: usa o CSV de outro cadastro (ex.: `cad_setor`, valor `CD_SETOR`, descrição `DS_SETOR`);
    - *SQL (DuckDB)*: 1ª coluna = código, 2ª = descrição. `{dados:ID}` lê o CSV de outro formulário. `$CAMPO` filtra pelo valor de outro campo da mesma linha (lista dependente; ex.: `where CD_BANCO = $CD_BANCO`, maiúsculas ou minúsculas). Enquanto o outro campo está vazio, o parâmetro vale `NULL` e a lista fica vazia;
    - **Id do metadado** (opcional, fontes SQL): lê a base DuckDB que o weKnow gera na pasta `duckdb` (ex.: `m_462_128_20261201165314.duckdb` = metadado **128**, o número depois do 2º `_`). Usa o arquivo mais recente do id e o expõe como a tabela `metadado`: `select CD_BANCO, DS_BANCO from metadado order by 2`. Para cruzar com outras bases na mesma consulta, use `{metadado:ID}`. A base é aberta só para leitura; se o arquivo mais novo estiver em uso pelo weKnow, usa o anterior do mesmo id;
    - *JavaScript*: retorna `[[1,'Setor A'], ...]`.
  - **Valor inicial** (ao clicar em *Novo*): fixo, JavaScript (`hoje()`, `inicioMes()`, `fimMes()`, `somarDias(n)`, `param('x')`, `linhas`...) ou SQL (1ª coluna da 1ª linha, também aceita o Id do metadado).
  - Casas decimais, **separador de milhar** (campos *Número*; ligado por padrão para decimal e desligado para inteiro, para não formatar códigos e contas), placeholder, somente leitura, oculto e valor único.
  - O botão **Testar** executa o SQL/JS na hora e mostra o resultado.
- **SQL**: gera o `read_csv` com os tipos certos para usar os dados em painéis do weKnow.

### Registros (`registro.html?id=...`)
- **Novo** inclui uma linha com os valores iniciais. **Salvar** (ou `Ctrl+S`) grava o CSV inteiro.
- Campos do tipo *Lista* têm pesquisa: digite parte da descrição (sem precisar de acento) e escolha com as setas e Enter. Apagar o texto e sair do campo limpa o valor.
- Campos *Número* aparecem formatados (`1.234,56`) e, ao clicar, ficam como `1234,56` para editar. Aceita vírgula ou ponto como decimal (`1.234` com grupos de 3 vale como milhar). O CSV grava `1234.56`.
- As linhas novas e alteradas ficam marcadas (verde/laranja), e cada uma tem **desfazer** e **excluir**.
- Valida obrigatório, tipo (inteiro/decimal/data), valor único e chaves únicas, destacando os campos com erro.
- Tem pesquisa, ordenação por coluna e paginação ("Registros por página" = 0 mostra todos, sem paginar).
- Se outra pessoa salvou nesse meio-tempo, o salvamento é recusado (HTTP 409) para não sobrescrever o trabalho dela.

## Exemplos incluídos
Usados pelos painéis 2 e 3 do `wkdata\5.2.240.wkdata`:
- `20261127163043` **Cadastro de Setores**: `CD_SETOR` (código por SQL `max+1`, único) e `DS_SETOR`.
- `20261127163023` **Metas por setor**: datas de início/fim do mês, setor vindo do Cadastro de Setores, tipo em lista fixa, valor decimal e ativo (checkbox).

## Pastas de dados
`formularios/`, `dados/` e `backup/` são criadas automaticamente pelo serviço e **não vão para o Git** (ver `.gitignore`), pois guardam os formulários e registros de cada servidor. As únicas exceções são os dois formulários de exemplo acima. A pasta `lib/` (duckdb instalado pelo `install.bat`) também fica fora.

## API

| método | rota | descrição |
|---|---|---|
| GET | `/api/status` | saúde do serviço |
| GET | `/api/forms` | lista os formulários |
| GET / POST / DELETE | `/api/forms/<id>` | lê / grava / exclui a configuração (a exclusão deixa cópia em `backup/`) |
| GET / POST | `/api/dados/<id>` | lê / grava os registros (`{linhas:[...], versao}`) |
| GET / POST | `/api/sql/<id>/<campo>/opcoes\|valorInicial` | executa o SQL **salvo** no campo |
| POST | `/api/sql/testar` | executa um SQL livre (usado pelo botão Testar) |

## Formato dos arquivos

`formularios/<id>.json`
```json
{
  "id": "cad_metas",
  "descricao": "Metas por setor",
  "versao": "2.5.0",
  "definicoes": { "porPagina": 0, "chavesUnicas": [["DT_INICIAL", "CD_SETOR", "TP_META"]] },
  "campos": [
    {
      "ordem": 3, "titulo": "Setor", "nomeCampo": "CD_SETOR",
      "tipoInput": "select", "tipoDado": "inteiro", "obrigatorio": true,
      "definicoes": {
        "opcoes": { "fonte": "form", "formId": "cad_setor", "campoValor": "CD_SETOR", "campoLabel": "DS_SETOR" },
        "valorInicial": { "fonte": "nenhum", "valor": "" },
        "largura": 180, "somenteLeitura": false, "oculto": false, "unico": false, "casasDecimais": "", "placeholder": ""
      }
    }
  ]
}
```

`versao` é gravada pelo servidor a cada salvamento, com a versão do wkforms que gravou o arquivo.

`dados/<id>.csv`: separado por `;`, UTF-8 com BOM e cabeçalho igual aos `nomeCampo`. Datas ficam como `AAAA-MM-DD` (campos *Mês/ano* gravam sempre o dia 01, ex.: `2026-12-01`), data/hora como `AAAA-MM-DD HH:MM`, decimais com ponto e booleanos como `true`/`false`. Se um campo sair do formulário, a coluna dele continua preservada no CSV.

## Histórico de versões

- **2.5.0**: `instalar_servico.bat` / `remover_servico.bat`: roda o wkforms como **serviço do Windows** pelo WinSW (incluído como `wkforms-servico.exe`), com reinício automático se o processo cair.
- **2.4.3**: inicialização automática mais robusta: a tarefa sobe 1 minuto após o boot, sem o limite de 3 dias do `schtasks` e sem a restrição de bateria; o serviço tenta abrir a porta por até 2 minutos e grava a saída em `wkforms.log`. Rode o `ativar_inicializacao.bat` de novo para recriar a tarefa.
- **2.4.2**: removido o `atualizar.bat` (bloqueado pelo antivírus em clientes); a atualização volta a ser pelos passos manuais.
- **2.4.1**: `atualizar.bat` sem PowerShell (download com `curl`/`tar` do Windows e sem autoelevação), para não ser bloqueado pelo antivírus.
- **2.4.0**: `atualizar.bat` para atualizar com dois cliques (para o serviço, atualiza por Git ou ZIP e pergunta se reativa a inicialização).
- **2.3.0**: tipo input **Mês/ano**: o usuário escolhe o mês (ex.: dezembro de 2026) e o CSV grava a data do dia 1 (`2026-12-01`).
- **2.2.1**: `$CAMPO` de um campo ainda vazio vai como `NULL` no SQL (antes ia `''` e dava *Conversion Error* em colunas numéricas ao clicar em Novo).
- **2.2.0**: campos *Número* exibidos no formato brasileiro (`1.234,56`), com opção **Separador de milhar** nas Definições. Só visual: o CSV continua com `1234.56`.
- **2.1.2**: valor único e chaves únicas também validados no servidor ao gravar (antes só no navegador; uma tela aberta com JavaScript antigo conseguia gravar duplicados).
- **2.1.1**: `$CAMPO` no SQL não diferencia maiúsculas/minúsculas (`$cd_banco` = `CD_BANCO`), inclusive para parâmetros da URL.
- **2.1.0**
  - Fontes SQL com **Id do metadado**: leem as bases `.duckdb` geradas pelo weKnow (tabela `metadado` e `{metadado:ID}`).
  - **Chaves únicas** compostas no formulário (ex.: `DT_REFERENCIA` + `CD_BANCO` + `NR_CONTA`).
  - Campos *Lista* da tela de registros com pesquisa.
- **2.0.0**: primeira versão do wkforms-v2.

## Segurança
O serviço não tem autenticação. Quem acessa a porta consegue ler e gravar os formulários e executar consultas DuckDB **somente leitura** (o serviço bloqueia `COPY`, `ATTACH`, `INSTALL`, `CREATE`... e aceita só `SELECT/WITH/FROM`). Mesmo assim, uma consulta pode ler qualquer arquivo que o usuário do serviço consiga abrir. Por isso, deixe a porta acessível apenas pela rede interna ou desative com `"permitir_sql": false`.
