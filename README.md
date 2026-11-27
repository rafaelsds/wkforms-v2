# wkforms-v2

Cadastro de formulários e registro de informações para o **weKnow**. As telas rodam num `iframe` dentro do painel do weKnow, e um serviço Python grava os arquivos no servidor.

**Versão atual: 2.0.0** (definida em `VERSAO` no `server.py`; aparece discreta no canto direito do cabeçalho das telas).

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

1. Copie a pasta `wkforms-v2` para `C:\Program Files\weKnow\` (ao lado de Client, Server...).
2. Confira o caminho do Python em `dir_python.bat`. Ele procura primeiro a pasta `Python` um nível acima do wkforms (ex.: `C:\Program Files\weKnow\Python`).
3. Edite o `config.json`, principalmente o campo **`url_publica`**: é o endereço que o **navegador do usuário** usa para chegar no serviço (ex.: `http://192.168.0.10:5600` ou `http://servidor-weknow:5600`). `localhost` só funciona quando o navegador roda no próprio servidor. Se o `url_publica` estiver com `localhost`, o `install.bat` troca automaticamente pelo IP desta máquina (o da placa de rede principal), mantendo a porta. Se os usuários acessam o servidor por outro IP ou por nome, ajuste depois à mão. Para rodar só esse ajuste: `python server.py --configurar-url`.
4. Rode o `install.bat` **como administrador**. Ele instala o `duckdb` dentro do projeto, na pasta `lib\`, e o serviço carrega de lá. Assim funciona qualquer que seja o usuário que roda o serviço (SYSTEM pela tarefa agendada, outro login etc.). Um `pip install duckdb` comum, sem admin, vai para a pasta do usuário (`AppData\Roaming\Python`) e o serviço rodando com outro usuário não o enxerga.
   - Para conferir: abra `http://<servidor>:5600/api/status`. O item `duckdb` mostra a versão e a pasta carregada, ou o erro real; `python` e `usuario` mostram com qual Python e usuário o serviço está rodando. O console do `start.bat` também mostra isso ao iniciar.
5. Rode o `start.bat` para iniciar o serviço. Para subir junto com o Windows, rode `ativar_inicializacao.bat` como administrador (cria uma tarefa agendada). Para desfazer, rode `desativar_inicializacao.bat` como administrador (para o serviço e remove a tarefa).
6. Libere a porta no firewall do servidor (ex.: `5600/TCP`).
7. No weKnow, crie os painéis com os SQLs da pasta `sql/`:
   - `01_cadastro_formulario.sql`: tela de cadastro de formulários;
   - `02_registros.sql`: tela de registros (parâmetro `:ID_FORM`);
   - `03_consultar_dados.sql`: exemplo de leitura dos CSVs em outros painéis.

> **HTTPS:** se o weKnow for acessado por `https://`, o navegador bloqueia um iframe `http://` (conteúdo misto). Nesse caso, publique o serviço atrás do Apache com HTTPS (proxy reverso) e ajuste `url_publica`.

### config.json

| chave | padrão | descrição |
|---|---|---|
| `host` / `porta` | `0.0.0.0` / `5600` | onde o serviço escuta (IPv4 e IPv6) |
| `url_publica` | `http://localhost:5600` | URL usada no `src` do iframe (lida pelos SQLs do weKnow) |
| `altura_iframe` | `calc(100vh - 110px)` | altura do iframe no weKnow para painéis **sem** barra de filtros: a altura da janela menos o cabeçalho e o rodapé do weKnow (ajuste os px se sobrar ou faltar espaço) |
| `altura_iframe_filtros` | `calc(100vh - 160px)` | altura do iframe para painéis **com** a barra horizontal de filtros (desconta também essa barra). Usada no `sql/02_registros.sql` |
| `dir_formularios`, `dir_dados`, `dir_backup` | pastas locais | podem ser caminhos absolutos |
| `csv_delimitador` / `csv_encoding` | `;` / `utf-8-sig` | formato do CSV (abre direto no Excel) |
| `backups_por_arquivo` | `20` | quantas cópias antigas manter por formulário |
| `permitir_sql` | `true` | habilita as fontes SQL (DuckDB) nos campos |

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
- **Campos**: ordem, título, nome do campo CSV (gerado a partir do título), tipo input, tipo dado, largura px (da coluna na tela de registros) e obrigatório.
- **Definições** (⚙ em cada campo):
  - **Opções da lista** (tipo input *Lista*):
    - *Lista fixa*: uma por linha, `1=Setor A`;
    - *Outro formulário*: usa o CSV de outro cadastro (ex.: `cad_setor`, valor `CD_SETOR`, descrição `DS_SETOR`);
    - *SQL (DuckDB)*: 1ª coluna = código, 2ª = descrição. `{dados:ID}` lê o CSV de outro formulário. `$CAMPO` filtra pelo valor de outro campo da mesma linha (lista dependente);
    - *JavaScript*: retorna `[[1,'Setor A'], ...]`.
  - **Valor inicial** (ao clicar em *Novo*): fixo, JavaScript (`hoje()`, `inicioMes()`, `fimMes()`, `somarDias(n)`, `param('x')`, `linhas`...) ou SQL (1ª coluna da 1ª linha).
  - Casas decimais, placeholder, somente leitura, oculto e valor único.
  - O botão **Testar** executa o SQL/JS na hora e mostra o resultado.
- **SQL**: gera o `read_csv` com os tipos certos para usar os dados em painéis do weKnow.
- **JSON**: mostra a configuração que será gravada.

### Registros (`registro.html?id=...`)
- **Novo** inclui uma linha com os valores iniciais. **Salvar** (ou `Ctrl+S`) grava o CSV inteiro.
- As linhas novas e alteradas ficam marcadas (verde/laranja), e cada uma tem **desfazer** e **excluir**.
- Valida obrigatório, tipo (inteiro/decimal/data) e valor único, destacando os campos com erro.
- Tem pesquisa, ordenação por coluna e paginação ("Registros por página" = 0 mostra todos, sem paginar).
- Se outra pessoa salvou nesse meio-tempo, o salvamento é recusado (HTTP 409) para não sobrescrever o trabalho dela.

## Pastas de dados
`formularios/`, `dados/` e `backup/` são criadas automaticamente pelo serviço e **não vão para o Git** (ver `.gitignore`), pois guardam os formulários e registros de cada servidor. A pasta `lib/` (duckdb instalado pelo `install.bat`) também fica fora.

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
  "versao": "2.0.0",
  "definicoes": { "porPagina": 0 },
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

`dados/<id>.csv`: separado por `;`, UTF-8 com BOM e cabeçalho igual aos `nomeCampo`. Datas ficam como `AAAA-MM-DD`, data/hora como `AAAA-MM-DD HH:MM`, decimais com ponto e booleanos como `true`/`false`. Se um campo sair do formulário, a coluna dele continua preservada no CSV.

## Segurança
O serviço não tem autenticação. Quem acessa a porta consegue ler e gravar os formulários e executar consultas DuckDB **somente leitura** (o serviço bloqueia `COPY`, `ATTACH`, `INSTALL`, `CREATE`... e aceita só `SELECT/WITH/FROM`). Mesmo assim, uma consulta pode ler qualquer arquivo que o usuário do serviço consiga abrir. Por isso, deixe a porta acessível apenas pela rede interna ou desative com `"permitir_sql": false`.
