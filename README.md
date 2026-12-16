# wkforms-v2

Cadastro de formulários e registro de informações para o **weKnow**. As telas rodam num `iframe` dentro do painel do weKnow, e um serviço Python grava os arquivos no servidor.

**Versão atual: 2.6.5** (definida em `VERSAO` no `server.py`; aparece discreta abaixo do título das telas e em `/api/status`).

```
weKnow (painel DuckDB)                     Servidor
┌──────────────────────────────┐          ┌──────────────────────────────────────────┐
│ SELECT '<iframe src=...>'    │  iframe  │ server.py  (127.0.0.1:5600, via Apache)  │
│   ┌────────────────────────┐ │ ───────► │  ├─ web/            páginas HTML/JS/CSS  │
│   │ form.html / registro   │ │  fetch   │  ├─ formularios/    <id>.json  (config)  │
│   └────────────────────────┘ │ ───────► │  ├─ dados/          <id>.csv   (dados)   │
└──────────────────────────────┘ /wkforms │  └─ backup/         cópias automáticas   │
                                          └──────────────────────────────────────────┘
```

As páginas são servidas **pelo próprio serviço Python**, e o weKnow só exibe o `iframe`, sem copiar JS/CSS para `server/www/data` do weKnow.

O serviço escuta só em `127.0.0.1` e é publicado pelo **Apache do weKnow** em `http://<servidor>/wkforms/` (proxy reverso). Assim:
- `http://<servidor>:5600` não abre de fora: só pelo endereço do weKnow;
- a API só responde a quem está **logado no weKnow** (ver [Login](#login));
- o wkforms usa o mesmo HTTP/HTTPS do weKnow.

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
2. Rode o `install.bat` **como administrador**. Ele localiza o Python, instala o `duckdb` dentro do projeto (pasta `lib\`, que o serviço carrega independente do usuário que o executa; se o serviço estiver rodando, ele é parado durante a instalação e iniciado de novo no final; se o pip falhar mas o `duckdb` que já estava na `lib\` carregar, só avisa e segue). Se o `config.json` não existir, ele é criado com os valores padrão. Por fim, prepara o Apache do weKnow (ver passo 4) e, se o `httpd.conf` já tiver o `Include` do wkforms, grava `"host": "127.0.0.1"` no `config.json`. Não há endereço para configurar: os painéis abrem o wkforms pelo caminho relativo `/wkforms/`, no mesmo endereço que o usuário usa para o weKnow (IP, nome ou `https://`).
   - Para conferir: abra `http://<servidor>/wkforms/api/status` no navegador; ele mostra só a versão (`{"ok": true, "versao": ...}`), pois o wkforms não abre direto no navegador (ver [Login](#login)). Os detalhes (`duckdb` com versão e pasta carregada ou o erro real, `python` e `usuario` do serviço) aparecem no início do log `wkforms-servico.out.log` e no console do `start.bat`.
3. Rode o `instalar_servico.bat` **como administrador**. Ele instala e inicia o serviço do Windows **weKnow - wkforms-v2** (`services.msc`; nome interno `wkforms-v2`, usado em `sc` e `Stop-Service`). Para remover, rode `remover_servico.bat` como administrador. O `start.bat` serve só para testar numa janela, com o serviço parado (os dois usam a mesma porta).
   - Usa o [WinSW](https://github.com/winsw/winsw) (`wkforms-servico.exe`, licença MIT, já incluído no projeto) para rodar o `server.py` como serviço.
   - Sobe com o Windows sem precisar de login (início automático atrasado) e **reinicia sozinho se o processo cair** (10 s, 30 s e 60 s). Se a rede ainda não estiver pronta no boot, o serviço tenta abrir a porta de novo por até 2 minutos.
   - A configuração é gerada em `wkforms-servico.xml`, com o Python e a pasta desta máquina. O `instalar_servico.bat` pode ser rodado de novo a qualquer momento: ele recria o serviço (faça isso se trocar o Python ou mover a pasta).
   - Log em `wkforms-servico.out.log` (início e acessos), `wkforms-servico.err.log` (erros) e `wkforms-servico.wrapper.log` (o próprio WinSW), na pasta do projeto, com rotação a cada 5 MB.
   - Para conferir: `sc query wkforms-v2`.
   - Instalações antigas com a tarefa agendada (`ativar_inicializacao.bat`): o `instalar_servico.bat` remove a tarefa automaticamente.
4. Publique o wkforms pelo Apache do weKnow:
   - o `install.bat` (passo 2) procura o Apache do weKnow uma pasta acima do projeto, em `..\Apache\conf` ou `..\<subpasta>\Apache\conf` (ex.: `C:\Program Files\weKnow\Oficial\Apache\conf`), e copia para lá o [`apache/httpd_wkforms.conf`](apache/httpd_wkforms.conf), já com a `porta` do `config.json`. Se a cópia anterior tiver sido alterada, ela é guardada como `httpd_wkforms.conf.bak`. Se o Apache estiver em outro lugar, informe a pasta: `install.bat "D:\weKnow\Apache\conf"`;
   - em seguida ele confere se o `httpd.conf` já tem o `Include`. **Ele não altera o `httpd.conf`**: se faltar, mostra uma **OBSERVAÇÃO** com o arquivo e a linha a acrescentar. Acrescente no final do `httpd.conf`:
     ```apache
     Include conf/httpd_wkforms.conf
     ```
   - depois de acrescentar o `Include`, rode o `install.bat` de novo: ele encontra o `Include` e grava `"host": "127.0.0.1"` no `config.json`;
   - reinicie o Apache do weKnow. O `httpd_wkforms.conf` carrega o `mod_proxy` e repassa `/wkforms/` para `http://127.0.0.1:5600/`;
   - sem o `install.bat` (ou se a cópia falhar por falta de permissão), copie o `apache\httpd_wkforms.conf` à mão para a pasta `conf` do Apache e acrescente a mesma linha;
   - **não** libere a porta 5600 no firewall: ela só é usada pelo Apache, na própria máquina;
   - atualizações do weKnow podem sobrescrever o `httpd.conf` ou a pasta `conf`: se `/wkforms/` parar de abrir depois de atualizar o weKnow, rode o `install.bat` de novo e confira a observação do `Include`;
   - se mudar a `porta` no `config.json`, rode o `install.bat` de novo para atualizar a cópia e reinicie o Apache.
5. No weKnow, importe o arquivo `wkdata\5.2.240.wkdata` para criar os painéis de exemplo, na pasta **WK Forms v2**:
   - **1 - Geração de Fórmulario**: tela de cadastro de formulários;
   - **2 - Cadastro Setor**: tela de registros do cadastro de setores;
   - **3 - Cadastro Meta Setor**: tela de registros das metas por setor.

   Os painéis abrem as telas pelo caminho relativo `/wkforms/` (o navegador usa o mesmo endereço do weKnow). Eles leem a altura do iframe do `config.json` em `C:\Program Files\weKnow\wkforms-v2\config.json`: se o wkforms estiver em outra pasta (ex.: `C:\Program Files\weKnow\Oficial\wkforms-v2`), ajuste esse caminho no SQL. Os SQLs desses painéis também estão na pasta `sql/` (`01_cadastro_formulario.sql`, `02_registros.sql` e `03_consultar_dados.sql`, este com um exemplo de leitura dos CSVs em outros painéis).

> **HTTPS:** como o wkforms é publicado pelo Apache do weKnow, ele usa o mesmo protocolo. Os painéis usam o caminho relativo `/wkforms/`, então `http://` e `https://` funcionam sem configuração (o proxy de `/wkforms/` vale para as duas portas do Apache).

### config.json

| chave | padrão | descrição |
|---|---|---|
| `host` / `porta` | `127.0.0.1` / `5600` | onde o serviço escuta. `127.0.0.1`: só a própria máquina (o Apache do weKnow). `0.0.0.0` abre para a rede (não recomendado) |
| `exigir_login` | `true` | a API só responde a quem está logado no weKnow (ver [Login](#login)) |
| `somente_iframe` | `true` | as telas e a API só abrem dentro do iframe do weKnow; abertas direto na barra do navegador, respondem "Esta tela só abre dentro do weKnow" |
| `weknow_url` | `http://127.0.0.1/weknow` | endereço da API do weKnow usado para validar a sessão. Deve ser o **mesmo weKnow** em que os usuários fazem login |
| `origens_permitidas` | `[]` | endereços extras (ex.: `"https://weknow.empresa.com.br"`) aceitos em gravações, além do próprio endereço do wkforms |
| `altura_iframe` | `calc(100vh - 110px)` | altura do iframe no weKnow para painéis **sem** barra de filtros: a altura da janela menos o cabeçalho e o rodapé do weKnow (ajuste os px se sobrar ou faltar espaço) |
| `altura_iframe_filtros` | `calc(100vh - 160px)` | altura do iframe para painéis **com** a barra horizontal de filtros (desconta também essa barra). Usada no `sql/02_registros.sql` |
| `dir_formularios`, `dir_dados`, `dir_backup` | pastas locais | podem ser caminhos absolutos |
| `dir_duckdb` | `../duckdb` | pasta onde o weKnow gera as bases `.duckdb` dos metadados (`C:\Program Files\weKnow\duckdb`), lida pelo **Id do metadado** |
| `csv_delimitador` / `csv_encoding` | `;` / `utf-8-sig` | formato do CSV (abre direto no Excel) |
| `backups_por_arquivo` | `20` | quantas cópias antigas manter por formulário |
| `permitir_sql` | `true` | habilita as fontes SQL (DuckDB) nos campos |

## Atualização

Atualiza só o código. O `config.json` e as pastas `formularios`, `dados`, `backup` e `lib` não são alterados.

**Com Git** (instalado pela opção *b*): rode `Stop-Service wkforms-v2`, depois `git pull` na pasta `C:\Program Files\weKnow\wkforms-v2` e, por fim, o `instalar_servico.bat` como administrador.

**Sem Git**, no **PowerShell como administrador** (se o `start.bat` estiver aberto, feche a janela dele antes):

1. Pare o serviço, baixe e copie a versão nova, e instale o serviço de novo:
   ```powershell
   Stop-Service wkforms-v2 -ErrorAction SilentlyContinue
   cd "C:\Program Files\weKnow"
   [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
   Invoke-WebRequest -UseBasicParsing "https://github.com/rafaelsds/wkforms-v2/archive/refs/heads/main.zip" -OutFile wkforms.zip
   Expand-Archive wkforms.zip -DestinationPath wkforms-novo -Force
   robocopy wkforms-novo\wkforms-v2-main wkforms-v2 /E /XD formularios dados backup lib /XF config.json
   Remove-Item wkforms.zip, wkforms-novo -Recurse -Force
   & ".\wkforms-v2\instalar_servico.bat"
   ```
   - O `Stop-Service` para o serviço antes da cópia (com ele rodando, o `wkforms-servico.exe` não pode ser sobrescrito). Se o serviço ainda não existir, não faz nada.
   - O `robocopy` só sobrescreve e acrescenta arquivos; nada que exista só no cliente é apagado.
   - O `instalar_servico.bat` recria e inicia o serviço. Em instalações antigas, remove também a tarefa agendada. No fim, ele pede uma tecla para fechar.
2. Confira a versão em `http://<servidor>/wkforms/api/status` (antes da 2.6.0: `http://<servidor>:5600/api/status`) e dê **Ctrl+F5** na tela do weKnow para carregar o JS novo.

Chaves novas do `config.json` não precisam ser copiadas: o `server.py` tem valores padrão para elas. Só rode o `install.bat` de novo se a versão nova pedir outro pacote Python.

### Migração para a 2.6.0 (login do weKnow)

A atualização não altera o `config.json`, então instalações anteriores continuam com o serviço aberto em `http://<servidor>:5600`. Com a 2.6.0, a API já passa a exigir login (`exigir_login` vale `true` mesmo sem estar no arquivo). Isso funciona nesse endereço antigo enquanto o wkforms estiver na mesma máquina do weKnow, porque o navegador envia o cookie do weKnow também para a porta 5600. Para fechar o acesso direto pela porta:

1. Rode o `install.bat` como administrador: ele copia o `httpd_wkforms.conf` para a pasta `conf` do Apache e avisa se falta o `Include conf/httpd_wkforms.conf` no `httpd.conf`. Acrescente a linha, se for o caso, e reinicie o Apache (passo 4 da Instalação).
2. Rode o `install.bat` de novo: com o `Include` presente, ele troca no `config.json` o `"host"` para `"127.0.0.1"`.
3. Reinicie o serviço, se o `install.bat` não o reiniciou: `Restart-Service wkforms-v2`.
4. Remova a regra do firewall que liberava a porta 5600, se houver.
5. Nos painéis do weKnow, troque o SQL pelo de `sql/01_cadastro_formulario.sql` e `sql/02_registros.sql` (versão 2.6.5), que usam o caminho relativo `/wkforms/` em vez do `url_publica`, e confira as telas. A chave `url_publica` do `config.json` pode ser apagada depois.

O login depende de o wkforms ser aberto **pelo endereço do weKnow** (o cookie da sessão só é enviado para ele). Se o wkforms rodar em **outra máquina**: aponte o `ProxyPass` da cópia em `Apache\conf\httpd_wkforms.conf` para ela, use `"host": "0.0.0.0"` com o firewall liberando a porta 5600 só para o IP do weKnow, e ajuste o `weknow_url` para o weKnow (ex.: `"http://192.168.0.100/weknow"`).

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
  "versao": "2.6.5",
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

- **2.6.5**: os painéis abrem o wkforms pelo caminho relativo `/wkforms/` (`sql/01`, `sql/02` e `wkdata`), no mesmo endereço do weKnow; sai o `url_publica` (o `install.bat` não precisa mais descobrir o IP, e IP, nome ou `https://` funcionam sem configuração). Painéis já criados precisam receber o SQL novo.
- **2.6.4**: `install.bat` cria o `config.json` com os valores padrão quando ele não existe (com o IP desta máquina no `url_publica`), pois os SQLs dos painéis leem esse arquivo.
- **2.6.3**: `install.bat` ajusta o `config.json` sozinho quando o `httpd.conf` já tem o `Include` do wkforms: `"host": "127.0.0.1"` e `url_publica` `http(s)://<servidor>/wkforms` (tira a porta do serviço). Sem o `Include`, mantém host e porta e avisa para rodar de novo depois.
- **2.6.2**: **só dentro do weKnow**: com `somente_iframe` (padrão `true`), as telas e a API não abrem direto na barra do navegador, mesmo logado no weKnow; só dentro do iframe do weKnow (o navegador informa isso no cabeçalho `Sec-Fetch-Dest`). Direto, `/api/status` mostra só a versão. Removida a página inicial (`index.html`): ficam só `form.html` e `registro.html`. Os `.bat` passam a ser gravados no repositório com quebra de linha Windows (CRLF, via `.gitattributes`), também no ZIP do GitHub. Com LF o cmd podia se perder nos rótulos do `install.bat` e, por exemplo, iniciar o servidor no meio da instalação.
- **2.6.1**: `install.bat` para o serviço `wkforms-v2` enquanto instala o `duckdb` (o serviço prende o `lib\_duckdb.pyd` e o pip dava "Acesso negado") e o inicia de novo no final; se o pip falhar mas o `duckdb` já instalado carregar, avisa e segue a instalação (url_publica e Apache).
- **2.6.0**: **login do weKnow**: a API só responde a quem está logado (cookie `access-token` validado no weKnow); o serviço passa a escutar só em `127.0.0.1` e é publicado pelo Apache do weKnow em `/wkforms/` (`apache/httpd_wkforms.conf`, copiado para o `Apache\conf` pelo `install.bat`, que também avisa se falta o `Include` no `httpd.conf`); gravações conferem a origem; sem CORS `*`. Instalações existentes: ver *Migração para a 2.6.0* em Atualização.
- **2.5.0**: o wkforms passa a rodar como **serviço do Windows** pelo WinSW (incluído como `wkforms-servico.exe`), com reinício automático se o processo cair: `instalar_servico.bat` / `remover_servico.bat`, também usado no fim da atualização. A tarefa agendada (`ativar_inicializacao.bat` / `desativar_inicializacao.bat`) foi removida; em instalações antigas, o `instalar_servico.bat` remove a tarefa, e os dois `.bat` antigos podem ser apagados da pasta.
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

## Login

Com `"exigir_login": true` (padrão), a API do wkforms só responde a quem está **logado no weKnow**:

- o weKnow guarda a sessão no cookie `access-token` (um JWT). Como o wkforms é aberto pelo mesmo endereço do weKnow (`/wkforms/`), o navegador envia esse cookie junto;
- o `server.py` valida o token **no próprio weKnow** (`weknow_url` + `/datasnap/rest/TUserViewApi/ListFavorite`, que responde 200 só com sessão válida). O resultado fica em cache por até 5 minutos, nunca além da expiração do token;
- sem sessão válida, a API responde **401** e a tela mostra *"Sessão do weKnow expirada"*;
- se o weKnow não responder, a API responde **502** com o endereço usado (confira o `weknow_url`);
- gravações (POST/DELETE) só são aceitas a partir das páginas do próprio wkforms: o cabeçalho `Origin` do navegador precisa ser o endereço do wkforms (ou estar em `origens_permitidas`). Isso impede que outro site grave dados usando a sessão do usuário;
- o log do serviço mostra o `userId` do weKnow em cada requisição;
- as páginas HTML/JS/CSS continuam públicas (são o mesmo código do GitHub); os formulários, os dados e o SQL ficam só na API.

Com `"somente_iframe": true` (padrão), o wkforms **só abre dentro do weKnow**: se alguém colar o endereço de uma tela ou da API direto na barra do navegador (mesmo logado no weKnow), recebe *"Esta tela só abre dentro do weKnow"* (403). O navegador informa como a página está sendo aberta no cabeçalho `Sec-Fetch-Dest` (`document` na barra, `iframe` dentro do weKnow); Chrome, Edge e Firefox atuais enviam esse cabeçalho. Direto na barra, só o `/api/status` responde, com a versão. É uma barreira de uso, não de segurança: quem controla o navegador (DevTools, extensões, `curl`) consegue montar a requisição, e por isso o login continua sendo exigido em tudo.

Limitação do weKnow: o logout **não** invalida o token no servidor; ele vale até expirar (cerca de 24 h). O mesmo vale para o wkforms.

## Segurança
- Mantenha `"host": "127.0.0.1"` e `"exigir_login": true`: o serviço fica acessível só pelo Apache do weKnow e só para usuários logados.
- Qualquer usuário logado no weKnow pode abrir o cadastro de formulários, gravar registros e executar consultas DuckDB **somente leitura** (o serviço bloqueia `COPY`, `ATTACH`, `INSTALL`, `CREATE`... e aceita só `SELECT/WITH/FROM`). Uma consulta pode ler qualquer arquivo que o usuário do serviço consiga abrir; se isso for um problema, desative com `"permitir_sql": false`.
