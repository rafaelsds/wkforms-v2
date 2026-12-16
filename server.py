"""
wkforms-v2 - servico de apoio aos formularios do weKnow.

- Serve as paginas HTML (pasta web/) que sao abertas dentro de um iframe no weKnow.
- Grava/le a configuracao dos formularios (formularios/<id>.json).
- Grava/le os registros de cada formulario (dados/<id>.csv).
- Executa as consultas SQL (DuckDB) definidas nos campos (opcoes de select / valor inicial).

Usa apenas a biblioteca padrao do Python (+ duckdb, opcional, para as fontes SQL).
"""

import base64
import csv
import io
import json
import mimetypes
import os
import re
import shutil
import socket
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

# Versao do projeto (exibida no cabecalho das telas e gravada no JSON de cada formulario salvo)
VERSAO = "2.6.4"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
# Pacotes instalados pelo install.bat ficam em <projeto>\lib (independe do usuario que roda o servico).
LIB_DIR = os.path.join(BASE_DIR, "lib")
if LIB_DIR not in sys.path:
    sys.path.insert(0, LIB_DIR)
WEB_DIR = os.path.join(BASE_DIR, "web")

CONFIG_PADRAO = {
    "host": "127.0.0.1",
    "porta": 5600,
    "url_publica": "http://localhost/wkforms",
    # Lidas pelos SQLs dos paineis do weKnow (altura do iframe), nao pelo server.py.
    "altura_iframe": "calc(100vh - 110px)",
    "altura_iframe_filtros": "calc(100vh - 160px)",
    "dir_formularios": "formularios",
    "dir_dados": "dados",
    "dir_backup": "backup",
    "dir_duckdb": "../duckdb",
    "csv_delimitador": ";",
    "csv_encoding": "utf-8-sig",
    "backups_por_arquivo": 20,
    "permitir_sql": True,
    # Login: a API so responde a quem esta logado no weKnow (cookie "access-token" validado no weKnow).
    "exigir_login": True,
    "somente_iframe": True,
    "weknow_url": "http://127.0.0.1/weknow",
    # Origens (alem do proprio endereco do wkforms) aceitas em gravacoes (POST/DELETE).
    "origens_permitidas": [],
}

ID_VALIDO = re.compile(r"^[A-Za-z0-9_\-]{1,64}$")
CAMPO_VALIDO = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
LIMITE_LINHAS_SQL = 5000

# Uma trava por arquivo evita duas gravacoes simultaneas no mesmo formulario/csv.
_travas = {}
_travas_lock = threading.Lock()


def trava(chave):
    with _travas_lock:
        if chave not in _travas:
            _travas[chave] = threading.Lock()
        return _travas[chave]


def carregar_config():
    cfg = dict(CONFIG_PADRAO)
    caminho = os.path.join(BASE_DIR, "config.json")
    if os.path.exists(caminho):
        with open(caminho, encoding="utf-8-sig") as f:
            cfg.update(json.load(f))
    for chave in ("dir_formularios", "dir_dados", "dir_backup"):
        if not os.path.isabs(cfg[chave]):
            cfg[chave] = os.path.join(BASE_DIR, cfg[chave])
        os.makedirs(cfg[chave], exist_ok=True)
    # Pasta das bases .duckdb geradas pelo weKnow (somente leitura; nao e criada).
    if not os.path.isabs(cfg["dir_duckdb"]):
        cfg["dir_duckdb"] = os.path.normpath(os.path.join(BASE_DIR, cfg["dir_duckdb"]))
    return cfg


CFG = carregar_config()


class ErroApi(Exception):
    def __init__(self, status, mensagem):
        super().__init__(mensagem)
        self.status = status
        self.mensagem = mensagem


# ---------------------------------------------------------------------------
# Arquivos
# ---------------------------------------------------------------------------

def validar_id(id_form):
    if not id_form or not ID_VALIDO.match(id_form):
        raise ErroApi(400, "Id inválido. Use apenas letras, números, '_' ou '-' (até 64 caracteres).")
    return id_form


def caminho_form(id_form):
    return os.path.join(CFG["dir_formularios"], validar_id(id_form) + ".json")


def caminho_dados(id_form):
    return os.path.join(CFG["dir_dados"], validar_id(id_form) + ".csv")


def versao_arquivo(caminho):
    """Identifica a versao do arquivo (para detectar gravacoes concorrentes)."""
    if not os.path.exists(caminho):
        return ""
    st = os.stat(caminho)
    return f"{st.st_mtime_ns}-{st.st_size}"


def gravar_atomico(caminho, conteudo, encoding):
    tmp = caminho + ".tmp"
    with open(tmp, "w", encoding=encoding, newline="") as f:
        f.write(conteudo)
    os.replace(tmp, caminho)


def fazer_backup(caminho, id_form):
    if not os.path.exists(caminho):
        return
    pasta = os.path.join(CFG["dir_backup"], id_form)
    os.makedirs(pasta, exist_ok=True)
    nome, ext = os.path.splitext(os.path.basename(caminho))
    destino = os.path.join(pasta, f"{nome}_{datetime.now():%Y%m%d_%H%M%S_%f}{ext}")
    shutil.copy2(caminho, destino)
    # Mantem apenas os N backups mais recentes de cada tipo de arquivo.
    limite = int(CFG.get("backups_por_arquivo") or 0)
    if limite > 0:
        antigos = sorted(
            (a for a in os.listdir(pasta) if a.endswith(ext)),
            reverse=True,
        )[limite:]
        for a in antigos:
            try:
                os.remove(os.path.join(pasta, a))
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Formularios
# ---------------------------------------------------------------------------

def ler_form(id_form):
    caminho = caminho_form(id_form)
    if not os.path.exists(caminho):
        raise ErroApi(404, f"Formulário '{id_form}' não encontrado.")
    with open(caminho, encoding="utf-8-sig") as f:
        return json.load(f)


def listar_forms():
    itens = []
    for nome in sorted(os.listdir(CFG["dir_formularios"])):
        if not nome.endswith(".json"):
            continue
        try:
            with open(os.path.join(CFG["dir_formularios"], nome), encoding="utf-8-sig") as f:
                form = json.load(f)
            itens.append({
                "id": form.get("id", nome[:-5]),
                "descricao": form.get("descricao", ""),
                "campos": len(form.get("campos", [])),
                "atualizadoEm": form.get("atualizadoEm", ""),
            })
        except Exception as e:  # arquivo corrompido nao derruba a lista
            itens.append({"id": nome[:-5], "descricao": f"[erro ao ler: {e}]", "campos": 0})
    return itens


def validar_form(form, id_url):
    if not isinstance(form, dict):
        raise ErroApi(400, "Conteúdo inválido.")
    id_form = str(form.get("id", "")).strip()
    if id_form != id_url:
        raise ErroApi(400, "O id do corpo não confere com o id da URL.")
    validar_id(id_form)
    if not str(form.get("descricao", "")).strip():
        raise ErroApi(400, "Informe a descrição do formulário.")
    campos = form.get("campos")
    if not isinstance(campos, list) or not campos:
        raise ErroApi(400, "O formulário precisa ter ao menos um campo.")
    vistos = set()
    for i, c in enumerate(campos, 1):
        nome = str(c.get("nomeCampo", "")).strip()
        if not CAMPO_VALIDO.match(nome):
            raise ErroApi(400, f"Campo {i}: nome do campo CSV '{nome}' inválido (letras, números e '_', iniciando por letra).")
        if nome.upper() in vistos:
            raise ErroApi(400, f"Campo '{nome}' está repetido.")
        vistos.add(nome.upper())
        if not str(c.get("titulo", "")).strip():
            raise ErroApi(400, f"Campo '{nome}': informe o título.")


def salvar_form(id_form, form):
    validar_form(form, id_form)
    def ordem(c):
        try:
            return float(c.get("ordem") or 0)
        except (TypeError, ValueError):
            return 0
    form["campos"].sort(key=ordem)
    form["atualizadoEm"] = datetime.now().isoformat(timespec="seconds")
    # versao do wkforms que gravou o arquivo (logo apos id/descricao no JSON)
    form.pop("versao", None)
    pos = 2 if "descricao" in form else 1
    itens = list(form.items())
    itens.insert(min(pos, len(itens)), ("versao", VERSAO))
    form.clear(); form.update(itens)
    caminho = caminho_form(id_form)
    with trava(caminho):
        versao_cliente = form.pop("_versao", None)
        if versao_cliente is not None and versao_cliente != versao_arquivo(caminho):
            raise ErroApi(409, "O formulário foi alterado por outra pessoa desde que foi aberto. Recarregue antes de salvar.")
        fazer_backup(caminho, id_form)
        gravar_atomico(caminho, json.dumps(form, ensure_ascii=False, indent=4), "utf-8")
        versao = versao_arquivo(caminho)
    # Cria o CSV so com o cabecalho, para que consultas {dados:ID} funcionem antes do 1o registro.
    csv_path = caminho_dados(id_form)
    with trava(csv_path):
        if not os.path.exists(csv_path):
            buf = io.StringIO()
            csv.writer(buf, delimiter=CFG["csv_delimitador"], lineterminator="\n").writerow(
                [c["nomeCampo"] for c in form["campos"]])
            gravar_atomico(csv_path, buf.getvalue(), CFG["csv_encoding"])
    return versao


def excluir_form(id_form):
    caminho = caminho_form(id_form)
    if not os.path.exists(caminho):
        raise ErroApi(404, f"Formulário '{id_form}' não encontrado.")
    with trava(caminho):
        fazer_backup(caminho, id_form)  # exclusao sempre deixa copia no backup
        os.remove(caminho)


# ---------------------------------------------------------------------------
# Dados (CSV)
# ---------------------------------------------------------------------------

def ler_dados(id_form):
    form = ler_form(id_form)
    caminho = caminho_dados(id_form)
    colunas_form = [c["nomeCampo"] for c in form.get("campos", [])]
    linhas, colunas_arquivo = [], []
    if os.path.exists(caminho):
        with open(caminho, encoding=CFG["csv_encoding"], newline="") as f:
            leitor = csv.DictReader(f, delimiter=CFG["csv_delimitador"])
            colunas_arquivo = leitor.fieldnames or []
            for linha in leitor:
                linhas.append({k: (v if v is not None else "") for k, v in linha.items() if k is not None})
    extras = [c for c in colunas_arquivo if c not in colunas_form]
    return {
        "colunas": colunas_form + extras,
        "colunasExtras": extras,
        "linhas": linhas,
        "versao": versao_arquivo(caminho),
    }


def validar_unicos(form, linhas):
    """Valor unico (por campo) e chaves unicas compostas, conferidos tambem no servidor:
    vale mesmo para uma tela aberta com JavaScript antigo ou outro cliente da API."""
    titulos = {c["nomeCampo"]: c.get("titulo") or c["nomeCampo"] for c in form.get("campos", [])}
    grupos = [[c["nomeCampo"]] for c in form.get("campos", []) if (c.get("definicoes") or {}).get("unico")]
    grupos += [g for g in (form.get("definicoes") or {}).get("chavesUnicas") or [] if isinstance(g, list) and g]
    for grupo in grupos:
        vistos = {}
        for n, linha in enumerate(linhas, 1):
            valores = tuple(str(linha.get(nome) if linha.get(nome) is not None else "").strip() for nome in grupo)
            if all(v == "" for v in valores):
                continue
            if valores in vistos:
                nomes = " + ".join(titulos.get(nome, nome) for nome in grupo)
                raise ErroApi(400, f"Registro repetido em {nomes}: {' / '.join(v or '(vazio)' for v in valores)} "
                                   f"(linhas {vistos[valores]} e {n}). Recarregue a página (Ctrl+F5) se ela não destacou o erro.")
            vistos[valores] = n


def salvar_dados(id_form, corpo):
    form = ler_form(id_form)
    linhas = corpo.get("linhas")
    if not isinstance(linhas, list):
        raise ErroApi(400, "Envie 'linhas' como lista.")
    colunas = [c["nomeCampo"] for c in form.get("campos", [])]
    # Colunas que existem no CSV mas sairam do formulario sao preservadas.
    for linha in linhas:
        for k in linha:
            if k not in colunas and not k.startswith("_"):
                colunas.append(k)

    obrigatorios = [c for c in form["campos"] if c.get("obrigatorio")]
    for n, linha in enumerate(linhas, 1):
        for c in obrigatorios:
            if str(linha.get(c["nomeCampo"], "")).strip() == "":
                raise ErroApi(400, f"Linha {n}: o campo '{c['titulo']}' é obrigatório.")
    validar_unicos(form, linhas)

    buf = io.StringIO()
    escritor = csv.writer(buf, delimiter=CFG["csv_delimitador"], lineterminator="\n")
    escritor.writerow(colunas)
    for linha in linhas:
        escritor.writerow(["" if linha.get(c) is None else str(linha.get(c)) for c in colunas])

    caminho = caminho_dados(id_form)
    with trava(caminho):
        versao_cliente = corpo.get("versao")
        if versao_cliente is not None and versao_cliente != versao_arquivo(caminho):
            raise ErroApi(409, "Os dados foram alterados por outra pessoa desde que foram carregados. Recarregue a página antes de salvar.")
        fazer_backup(caminho, id_form)
        gravar_atomico(caminho, buf.getvalue(), CFG["csv_encoding"])
        return {"versao": versao_arquivo(caminho), "linhas": len(linhas)}


# ---------------------------------------------------------------------------
# SQL (DuckDB)
# ---------------------------------------------------------------------------

def _sql_literal(texto):
    return "'" + texto.replace("'", "''") + "'"


def preparar_sql(sql):
    """Valida o SQL e troca os atalhos {dados:ID} / {form:ID} pelo read_csv do arquivo."""
    sql = (sql or "").strip().rstrip(";").strip()
    if not sql:
        raise ErroApi(400, "SQL vazio.")
    if ";" in sql:
        raise ErroApi(400, "Informe apenas um comando SQL.")
    if not re.match(r"^(select|with|from|values)\b", sql, re.IGNORECASE):
        raise ErroApi(400, "Somente consultas (SELECT / WITH / FROM) são permitidas.")
    if re.search(r"\b(copy|attach|install|load|export|import|pragma|create|insert|update|delete|drop|alter)\b", sql, re.IGNORECASE):
        raise ErroApi(400, "Comando não permitido na consulta.")

    def trocar(m):
        id_ref = m.group(2)
        caminho = caminho_dados(id_ref)
        if not os.path.exists(caminho):
            raise ErroApi(400, f"Não há dados gravados para o formulário '{id_ref}'.")
        return (
            f"read_csv({_sql_literal(caminho)}, delim={_sql_literal(CFG['csv_delimitador'])}, "
            f"header=true, all_varchar=true)"
        )

    sql = re.sub(r"\{(dados|form):([A-Za-z0-9_\-]+)\}", trocar, sql)
    # {metadado:ID} vira a view md_<ID>, criada em executar_sql a partir da base .duckdb do weKnow.
    return re.sub(r"\{metadado:(\d+)\}", lambda m: f"md_{m.group(1)}", sql)


def arquivos_metadado(id_md):
    """Bases .duckdb do metadado, da mais recente para a mais antiga.
    O nome segue o padrao m_<x>_<ID>_<AAAAMMDDHHMMSS>.duckdb: o id e o numero depois do 2o '_'."""
    id_md = str(id_md or "").strip()
    if not re.fullmatch(r"\d+", id_md):
        raise ErroApi(400, f"Id do metadado inválido: '{id_md}'. Informe só o número (ex.: 128).")
    pasta = CFG["dir_duckdb"]
    if not os.path.isdir(pasta):
        raise ErroApi(400, f"Pasta das bases DuckDB do weKnow não encontrada: {pasta} (ajuste 'dir_duckdb' no config.json).")
    achados = []
    for nome in os.listdir(pasta):
        base, ext = os.path.splitext(nome)
        partes = base.split("_")
        if ext.lower() == ".duckdb" and len(partes) >= 3 and partes[2] == id_md:
            caminho = os.path.join(pasta, nome)
            achados.append(("_".join(partes[3:]), os.path.getmtime(caminho), caminho))
    if not achados:
        raise ErroApi(400, f"Nenhuma base do metadado {id_md} em {pasta} (esperado m_<x>_{id_md}_<data>.duckdb).")
    return [c for _, _, c in sorted(achados, reverse=True)]


def anexar_metadado(con, id_md, apelido):
    """Anexa (somente leitura) a base mais recente do metadado e cria a view <apelido> com a tabela dela.
    Se o arquivo mais novo estiver em uso (o weKnow ainda gravando), tenta o anterior."""
    erros = []
    for caminho in arquivos_metadado(id_md):
        banco = apelido + "_db"
        try:
            con.execute(f"ATTACH {_sql_literal(caminho)} AS {banco} (READ_ONLY)")
        except Exception as e:
            erros.append(f"{os.path.basename(caminho)}: {e}")
            continue
        tabelas = con.execute(
            "select schema_name, table_name from duckdb_tables() where database_name = ? "
            "union all select schema_name, view_name from duckdb_views() where database_name = ? and not internal",
            [banco, banco]).fetchall()
        if not tabelas:
            raise ErroApi(400, f"A base {os.path.basename(caminho)} não tem tabelas.")
        nome_arq = os.path.splitext(os.path.basename(caminho))[0]
        esquema, tabela = next((t for t in tabelas if t[1] == nome_arq), tabelas[0])
        con.execute(f'CREATE TEMP VIEW {apelido} AS SELECT * FROM {banco}."{esquema}"."{tabela}"')
        return
    raise ErroApi(400, f"Não foi possível abrir a base do metadado {id_md}: " + " | ".join(erros[:3]))


def usuario_atual():
    try:
        import getpass
        return getpass.getuser()
    except Exception:
        return "?"


def carregar_duckdb():
    """Importa o duckdb; se falhar, explica qual Python/usuario esta rodando o servico e o erro real."""
    try:
        import duckdb
        return duckdb
    except Exception as e:  # ImportError, DLL ausente etc.
        import importlib
        importlib.invalidate_caches()
        try:
            import duckdb  # tenta de novo (ex.: instalado em lib/ depois que o servico subiu)
            return duckdb
        except Exception:
            pass
        raise ErroApi(500,
            f"Não foi possível carregar o duckdb no Python do serviço. Erro: {type(e).__name__}: {e}. "
            f"Python: {sys.executable} | usuário: {usuario_atual()}. "
            f"Solução: no servidor, rode o install.bat como administrador (instala o duckdb em {LIB_DIR}) "
            f"e reinicie o serviço.")


def info_duckdb():
    try:
        d = carregar_duckdb()
        return {"ok": True, "versao": getattr(d, "__version__", "?"), "local": os.path.dirname(getattr(d, "__file__", "") or "")}
    except ErroApi as e:
        return {"ok": False, "erro": e.mensagem}


def executar_sql(sql, params=None, metadado=None):
    if not CFG.get("permitir_sql", True):
        raise ErroApi(403, "Consultas SQL estão desabilitadas no config.json.")
    duckdb = carregar_duckdb()
    sql = preparar_sql(sql)
    # Parametros nomeados ($NOME) usados no SQL recebem o valor enviado pela pagina.
    usados = set(re.findall(r"\$([A-Za-z_][A-Za-z0-9_]*)", sql))
    # o nome do parametro nao diferencia maiusculas/minusculas ($cd_banco = CD_BANCO)
    recebidos = {str(k).upper(): v for k, v in (params or {}).items()}
    valores = {k: (params or {}).get(k, recebidos.get(k.upper())) for k in usados}
    # campo ainda vazio vira NULL: "CD_BANCO = $CD_BANCO" so nao retorna linhas
    # (com '' o DuckDB falha ao converter texto vazio para numero/data)
    valores = {k: (None if v is None or str(v).strip() == "" else v) for k, v in valores.items()}
    con = duckdb.connect(":memory:")
    try:
        # Bases .duckdb do weKnow: o id do campo vira a view "metadado"; {metadado:ID} vira md_<ID>.
        if str(metadado or "").strip():
            anexar_metadado(con, metadado, "metadado")
        for id_md in sorted(set(re.findall(r"\bmd_(\d+)\b", sql))):
            anexar_metadado(con, id_md, f"md_{id_md}")
        cur = con.execute(sql, valores) if valores else con.execute(sql)
        colunas = [d[0] for d in cur.description]
        linhas = cur.fetchmany(LIMITE_LINHAS_SQL)
    except ErroApi:
        raise
    except Exception as e:
        raise ErroApi(400, f"Erro no SQL: {e}")
    finally:
        con.close()

    def norm(v):
        if v is None:
            return ""
        if hasattr(v, "isoformat"):
            return v.isoformat()
        return v if isinstance(v, (int, float, bool, str)) else str(v)

    return {"colunas": colunas, "linhas": [[norm(v) for v in l] for l in linhas]}


def sql_do_campo(id_form, nome_campo, tipo, params):
    """Executa o SQL salvo na configuracao do campo (a pagina de registros nao envia SQL livre)."""
    form = ler_form(id_form)
    campo = next((c for c in form.get("campos", []) if c.get("nomeCampo") == nome_campo), None)
    if not campo:
        raise ErroApi(404, f"Campo '{nome_campo}' não existe no formulário.")
    defs = (campo.get("definicoes") or {}).get(tipo) or {}
    if defs.get("fonte") != "sql":
        raise ErroApi(400, f"O campo '{nome_campo}' não usa SQL em '{tipo}'.")
    return executar_sql(defs.get("valor", ""), params, defs.get("metadado"))


# ---------------------------------------------------------------------------
# Login do weKnow
# ---------------------------------------------------------------------------
# A sessao do weKnow e o cookie "access-token" (um JWT) gravado no navegador. Como o wkforms fica no
# mesmo endereco do weKnow (proxy /wkforms/ no Apache), o navegador envia esse cookie junto.
# O wkforms nao conhece o segredo do JWT: o token e validado perguntando ao proprio weKnow, num
# endpoint leve da API (200 = sessao valida; 401/403 = invalida). O resultado fica em cache.
COOKIE_SESSAO = "access-token"
ENDPOINT_VALIDACAO = "/datasnap/rest/TUserViewApi/ListFavorite"
CACHE_VALIDO_S = 300      # sessao valida: revalida a cada 5 minutos (e nunca depois do exp do token)
CACHE_INVALIDO_S = 30
MSG_LOGIN = "Sessão do weKnow não encontrada ou expirada. Entre no weKnow e abra a tela de novo."
_sessoes = {}
_sessoes_lock = threading.Lock()
# sem proxy do sistema: o weKnow normalmente e acessado localmente (127.0.0.1)
_abrir_url = urllib.request.build_opener(urllib.request.ProxyHandler({})).open


def payload_jwt(token):
    """Le o payload do JWT SEM validar a assinatura (usado so para exp/usuario no log)."""
    try:
        parte = token.split(".")[1]
        parte += "=" * (-len(parte) % 4)
        dados = json.loads(base64.urlsafe_b64decode(parte))
        return dados if isinstance(dados, dict) else {}
    except Exception:
        return {}


def validar_sessao(token):
    """Retorna o payload do token se a sessao do weKnow e valida; senao levanta ErroApi(401)."""
    if not token:
        raise ErroApi(401, MSG_LOGIN)
    agora = time.time()
    with _sessoes_lock:
        item = _sessoes.get(token)
    if item and item[1] > agora:
        if item[0]:
            return item[2]
        raise ErroApi(401, MSG_LOGIN)

    info = payload_jwt(token)
    exp = info.get("exp")
    if isinstance(exp, (int, float)) and exp <= agora:
        valido = False
    else:
        url = str(CFG["weknow_url"]).rstrip("/") + ENDPOINT_VALIDACAO
        req = urllib.request.Request(url, data=b"", method="POST",
                                     headers={"Cookie": f"{COOKIE_SESSAO}={token}"})
        try:
            with _abrir_url(req, timeout=10) as resp:
                valido = 200 <= resp.status < 300
        except urllib.error.HTTPError as e:
            if e.code not in (401, 403):
                raise ErroApi(502, f"Não foi possível validar a sessão no weKnow ({url}): HTTP {e.code}.")
            valido = False
        except (urllib.error.URLError, OSError) as e:
            motivo = getattr(e, "reason", e)
            raise ErroApi(502, f"Não foi possível validar a sessão no weKnow ({url}): {motivo}. "
                               "Confira o weknow_url no config.json.")

    expira = agora + (CACHE_VALIDO_S if valido else CACHE_INVALIDO_S)
    if valido and isinstance(exp, (int, float)):
        expira = min(expira, exp)
    with _sessoes_lock:
        if len(_sessoes) >= 1000:
            for chave in [k for k, v in _sessoes.items() if v[1] <= agora]:
                del _sessoes[chave]
            if len(_sessoes) >= 1000:
                _sessoes.clear()
        _sessoes[token] = (valido, expira, info)
    if not valido:
        raise ErroApi(401, MSG_LOGIN)
    return info


# ---------------------------------------------------------------------------
# HTTP
# ---------------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    server_version = "wkforms-v2"

    usuario = None

    def log_message(self, fmt, *args):
        cab = getattr(self, "headers", None)
        quem = (cab.get("X-Forwarded-For") or "").split(",")[0].strip() if cab else ""
        quem = quem or self.address_string()
        if self.usuario:
            quem += f" usuario={self.usuario.get('userId', '?')}"
        sys.stdout.write(f"[{datetime.now():%d/%m %H:%M:%S}] {quem} {fmt % args}\n")

    # -- seguranca --------------------------------------------------------
    def _token_sessao(self):
        for parte in (self.headers.get("Cookie") or "").split(";"):
            nome, _, valor = parte.strip().partition("=")
            if nome == COOKIE_SESSAO:
                return valor.strip().strip('"')
        return ""

    def _verificar_origem(self):
        """Gravacoes so a partir das paginas do proprio wkforms (protege contra CSRF).
        Pelo proxy do Apache, o endereco do navegador vem em X-Forwarded-Host."""
        origem = self.headers.get("Origin")
        if origem is None:
            return  # chamada fora do navegador (o login continua valendo)
        hosts = {h.strip().lower() for h in (self.headers.get("X-Forwarded-Host") or "").split(",") if h.strip()}
        hosts.add((self.headers.get("Host") or "").strip().lower())
        for url in [CFG.get("url_publica")] + list(CFG.get("origens_permitidas") or []):
            hosts.add(urlparse(str(url or "")).netloc.lower())
        if urlparse(origem).netloc.lower() not in hosts - {""}:
            raise ErroApi(403, f"Origem não permitida: {origem}")

    def _json(self, status, dados):
        corpo = json.dumps(dados, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corpo)

    def _corpo_json(self):
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho > 50 * 1024 * 1024:
            raise ErroApi(413, "Conteúdo muito grande.")
        bruto = self.rfile.read(tamanho) if tamanho else b"{}"
        try:
            return json.loads(bruto.decode("utf-8-sig") or "{}")
        except json.JSONDecodeError:
            raise ErroApi(400, "JSON inválido.")

    def _navegacao_direta(self):
        """True quando o navegador abre o endereco direto na barra (aba/janela), e nao dentro
        do iframe do weKnow nem por fetch das telas. Navegadores atuais enviam Sec-Fetch-Dest:
        "document" (aba), "iframe" (dentro do weKnow), "empty" (fetch), "script", "style"..."""
        return (CFG.get("somente_iframe", True)
                and (self.headers.get("Sec-Fetch-Dest") or "").lower() == "document")

    def _bloqueado(self):
        corpo = ("<!DOCTYPE html><html lang='pt-br'><head><meta charset='utf-8'><title>wkforms-v2</title></head>"
                 "<body style='font-family:Segoe UI,Arial,sans-serif;margin:3em;color:#444'>"
                 "<h3>wkforms-v2</h3><p>Esta tela só abre dentro do weKnow.</p></body></html>").encode("utf-8")
        self.send_response(403)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(corpo)

    def _estatico(self, caminho_url):
        rel = unquote(caminho_url).lstrip("/")
        if not rel:
            return self._json(404, {"erro": "Não encontrado."})
        caminho = os.path.normpath(os.path.join(WEB_DIR, rel))
        if not caminho.startswith(WEB_DIR) or not os.path.isfile(caminho):
            return self._json(404, {"erro": "Não encontrado."})
        with open(caminho, "rb") as f:
            conteudo = f.read()
        tipo = mimetypes.guess_type(caminho)[0] or "application/octet-stream"
        if tipo.startswith("text/") or tipo in ("application/javascript", "application/json"):
            tipo += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(conteudo)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(conteudo)

    # -- roteamento -------------------------------------------------------
    def do_OPTIONS(self):
        # sem CORS: as paginas e a API estao na mesma origem
        self.send_response(204)
        self.send_header("Allow", "GET, POST, DELETE, OPTIONS")
        self.end_headers()

    def do_GET(self):
        self._rotear("GET")

    def do_POST(self):
        self._rotear("POST")

    def do_DELETE(self):
        self._rotear("DELETE")

    def _rotear(self, metodo):
        url = urlparse(self.path)
        partes = [unquote(p) for p in url.path.strip("/").split("/") if p]
        try:
            if self._navegacao_direta():
                # aberto direto na barra do navegador: so o status minimo, para conferir a versao
                if partes == ["api", "status"] and metodo == "GET":
                    return self._json(200, {"ok": True, "versao": VERSAO})
                return self._bloqueado()
            if not partes or partes[0] != "api":
                if metodo != "GET":
                    raise ErroApi(405, "Método não permitido.")
                return self._estatico(url.path)

            rota = partes[1:]
            if metodo != "GET":
                self._verificar_origem()
            if CFG.get("exigir_login", True):
                try:
                    self.usuario = validar_sessao(self._token_sessao())
                except ErroApi:
                    if rota == ["status"]:
                        # sem login, o status so confirma que o servico esta no ar
                        return self._json(200, {"ok": True, "versao": VERSAO, "login": False})
                    raise
            if rota == ["status"]:
                return self._json(200, {
                    "ok": True, "versao": VERSAO, "hora": datetime.now().isoformat(timespec="seconds"),
                    "dirDados": CFG["dir_dados"], "delimitador": CFG["csv_delimitador"],
                    "python": sys.executable, "usuario": usuario_atual(), "duckdb": info_duckdb(),
                })

            if rota[:1] == ["forms"]:
                if len(rota) == 1 and metodo == "GET":
                    return self._json(200, listar_forms())
                if len(rota) == 2:
                    id_form = rota[1]
                    if metodo == "GET":
                        form = ler_form(id_form)
                        form["_versao"] = versao_arquivo(caminho_form(id_form))
                        return self._json(200, form)
                    if metodo == "POST":
                        versao = salvar_form(id_form, self._corpo_json())
                        return self._json(200, {"ok": True, "id": id_form, "versao": versao})
                    if metodo == "DELETE":
                        excluir_form(id_form)
                        return self._json(200, {"ok": True})

            if rota[:1] == ["dados"] and len(rota) == 2:
                if metodo == "GET":
                    return self._json(200, ler_dados(rota[1]))
                if metodo == "POST":
                    return self._json(200, {"ok": True, **salvar_dados(rota[1], self._corpo_json())})

            # /api/sql/<form>/<campo>/<opcoes|valorInicial>  (usa o SQL salvo no campo)
            if rota[:1] == ["sql"] and len(rota) == 4 and rota[3] in ("opcoes", "valorInicial"):
                params = {k: v[0] for k, v in parse_qs(url.query).items()}
                if metodo == "POST":
                    params.update(self._corpo_json().get("params") or {})
                return self._json(200, sql_do_campo(rota[1], rota[2], rota[3], params))

            # /api/sql/testar  (usado pela tela de cadastro para testar o SQL antes de salvar)
            if rota == ["sql", "testar"] and metodo == "POST":
                corpo = self._corpo_json()
                return self._json(200, executar_sql(corpo.get("sql", ""), corpo.get("params"), corpo.get("metadado")))

            raise ErroApi(404, "Rota não encontrada.")
        except ErroApi as e:
            self._json(e.status, {"erro": e.mensagem})
        except Exception as e:
            traceback.print_exc()
            self._json(500, {"erro": f"Erro interno: {e}"})


class ServidorDuplo(ThreadingHTTPServer):
    """Escuta em IPv4 e IPv6 ao mesmo tempo (evita atraso de ~2s no 'localhost' do Windows)."""
    address_family = socket.AF_INET6
    daemon_threads = True

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


def main():
    host, porta = CFG["host"], int(CFG["porta"])
    # No boot a rede pode ainda nao estar pronta: tenta abrir a porta por ate ~2 minutos.
    for tentativa in range(1, 25):
        try:
            if host in ("0.0.0.0", "::", "") and socket.has_ipv6:
                servidor = ServidorDuplo(("::", porta), Handler)
            else:
                servidor = ThreadingHTTPServer((host, porta), Handler)
                servidor.daemon_threads = True
            break
        except OSError as e:
            print(f"[{datetime.now():%d/%m %H:%M:%S}] nao foi possivel abrir {host}:{porta} "
                  f"(tentativa {tentativa}): {e}", flush=True)
            if tentativa == 24:
                raise
            time.sleep(5)
    print("=" * 60)
    print(f" wkforms-v2 rodando em http://{CFG['host']}:{CFG['porta']}")
    print(f" URL publica (iframe): {CFG['url_publica']}")
    print(f" Formularios: {CFG['dir_formularios']}")
    print(f" Dados:       {CFG['dir_dados']}")
    print(f" Bases weKnow:{CFG['dir_duckdb']}")
    print(f" Python:      {sys.executable} (usuario: {usuario_atual()})")
    dk = info_duckdb()
    print(f" duckdb:      {dk['versao'] + ' em ' + dk['local'] if dk['ok'] else 'NAO CARREGOU -> ' + dk['erro']}")
    print("=" * 60)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()


def ip_da_maquina():
    """IP da placa de rede usada para sair da maquina (rota padrao). Nenhum pacote e enviado."""
    candidatos = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            candidatos.append(s.getsockname()[0])
    except OSError:
        pass
    try:
        candidatos += socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        pass
    for ip in candidatos:
        if ip and not ip.startswith(("127.", "0.", "169.254.")):
            return ip
    return None


def configurar_url_publica(apache_ok=False):
    """Usado pelo install.bat.
    - url_publica com localhost: troca pelo IP desta maquina.
    - Com o Include do wkforms no httpd.conf (apache_ok): passa a publicar pelo Apache:
      "host" 127.0.0.1 e url_publica http(s)://<servidor>/wkforms (tirando a porta do servico).
    Sem o Include, o host e a porta do url_publica nao sao alterados (os paineis continuariam
    apontando para um endereco que ainda nao funciona)."""
    caminho = os.path.join(BASE_DIR, "config.json")
    criar = not os.path.exists(caminho)
    if criar:
        # os SQLs dos paineis leem o config.json (url_publica, altura_iframe): cria com os padroes
        cfg = dict(CONFIG_PADRAO)
        print("config.json nao encontrado: criando com os valores padrao.")
    else:
        with open(caminho, encoding="utf-8-sig") as f:
            cfg = json.load(f)
    porta_servico = int(cfg.get("porta") or CONFIG_PADRAO["porta"])
    url = str(cfg.get("url_publica") or "http://localhost/wkforms")
    u = urlparse(url)
    servidor = u.hostname or "localhost"
    mudou = []
    if servidor.lower() in ("localhost", "127.0.0.1", "::1"):
        ip = ip_da_maquina()
        if ip:
            servidor = ip
        else:
            print("Nao foi possivel descobrir o IP desta maquina; ajuste o url_publica no config.json.")
    porta = u.port
    caminho_url = u.path.rstrip("/")
    if apache_ok:
        if porta == porta_servico:
            porta = None  # apontava direto para o servico; agora vai pelo Apache
        caminho_url = "/wkforms"
        if str(cfg.get("host", "")) != "127.0.0.1":
            mudou.append(f"host: {cfg.get('host', '(padrao)')}  ->  127.0.0.1")
            cfg["host"] = "127.0.0.1"
    nova = f"{u.scheme or 'http'}://{servidor}{f':{porta}' if porta else ''}{caminho_url}"
    if nova != url:
        mudou.append(f"url_publica: {url}  ->  {nova}")
        cfg["url_publica"] = nova
    if mudou or criar:
        gravar_atomico(caminho, json.dumps(cfg, ensure_ascii=False, indent=4) + "\n", "utf-8")
        print("config.json criado:" if criar else "config.json atualizado:")
        for m in mudou:
            print("  " + m)
        print("Se os usuarios acessam o weKnow por outro IP, nome ou https, ajuste o url_publica no config.json.")
    else:
        print(f"config.json mantido: host {cfg.get('host')}, url_publica {url}")
    if apache_ok and mudou:
        print("O wkforms passa a abrir por /wkforms/ no Apache: reinicie o Apache do weKnow se acabou de")
        print("incluir o Include, e reinicie o servico (o install.bat faz isso se o servico estava rodando).")
    elif str(cfg.get("host", "")) != "127.0.0.1" or u.port == porta_servico:
        print("Host e porta do config.json mantidos ate o Include existir no httpd.conf.")
        print("Depois de acrescentar o Include e reiniciar o Apache, rode o install.bat de novo: ele troca")
        print('para "host": "127.0.0.1" e url_publica http://<servidor>/wkforms.')
    return 0


RE_INCLUDE_WKFORMS = re.compile(r'^\s*Include(?:Optional)?\s+"?([^"\r\n]*httpd_wkforms\.conf)"?\s*$', re.I | re.M)


def localizar_conf_apache(informado=None):
    """Pasta conf do Apache do weKnow: a informada, ou <pasta acima do projeto>\\Apache\\conf,
    ou <pasta acima>\\<qualquer subpasta>\\Apache\\conf (ex.: weKnow\\Oficial\\Apache\\conf)."""
    if informado:
        return [informado]
    acima = os.path.dirname(BASE_DIR)
    candidatos = [os.path.join(acima, "Apache", "conf")]
    try:
        for nome in sorted(os.listdir(acima)):
            candidatos.append(os.path.join(acima, nome, "Apache", "conf"))
    except OSError:
        pass
    return [c for c in candidatos if os.path.isfile(os.path.join(c, "httpd.conf"))]


def configurar_apache(informado=None):
    """Usado pelo install.bat: copia o apache\\httpd_wkforms.conf para a pasta conf do Apache do
    weKnow (com a porta do config.json) e confere se o httpd.conf ja tem o Include.
    Nao altera o httpd.conf nem reinicia o Apache; so orienta."""
    origem = os.path.join(BASE_DIR, "apache", "httpd_wkforms.conf")
    linha = "Include conf/httpd_wkforms.conf"
    achados = localizar_conf_apache(informado)
    if not achados or not os.path.isfile(os.path.join(achados[0], "httpd.conf")):
        print("OBSERVACAO: pasta do Apache do weKnow nao encontrada"
              + (f" em {informado}" if informado else f" (procurado em {os.path.dirname(BASE_DIR)}\\Apache\\conf e {os.path.dirname(BASE_DIR)}\\*\\Apache\\conf)") + ".")
        print(f"  Copie {origem} para a pasta conf do Apache do weKnow,")
        print(f"  acrescente no final do httpd.conf a linha:  {linha}")
        print("  e reinicie o Apache. Ou rode de novo informando a pasta:  install.bat \"<pasta>\\Apache\\conf\"")
        return False
    if len(achados) > 1:
        print("Mais de um Apache encontrado; usando o primeiro: " + " | ".join(achados))
    conf = achados[0]
    destino = os.path.join(conf, "httpd_wkforms.conf")
    try:
        with open(os.path.join(BASE_DIR, "config.json"), encoding="utf-8-sig") as f:
            porta = int(json.load(f).get("porta") or CONFIG_PADRAO["porta"])
    except (OSError, ValueError):
        porta = CONFIG_PADRAO["porta"]
    with open(origem, encoding="utf-8") as f:
        texto = f.read().replace("127.0.0.1:5600", f"127.0.0.1:{porta}")
    try:
        atual = None
        if os.path.isfile(destino):
            with open(destino, encoding="utf-8", errors="replace") as f:
                atual = f.read()
        if atual is not None and atual.replace("\r\n", "\n") != texto.replace("\r\n", "\n"):
            shutil.copy2(destino, destino + ".bak")
            print(f"O {destino} era diferente; copia anterior salva em httpd_wkforms.conf.bak")
        with open(destino, "w", encoding="utf-8", newline="\r\n") as f:
            f.write(texto.replace("\r\n", "\n"))
        print(f"Copiado: {destino}" + (f" (porta {porta})" if porta != 5600 else ""))
    except OSError as e:
        print(f"ERRO ao copiar para {destino}: {e}")
        print("  Rode o install.bat como administrador, ou copie o arquivo manualmente.")
    with open(os.path.join(conf, "httpd.conf"), encoding="utf-8", errors="replace") as f:
        includes = RE_INCLUDE_WKFORMS.findall(f.read())
    if includes:
        print(f"httpd.conf ja tem o Include: {includes[0].strip()}")
        if not includes[0].replace("\\", "/").strip().lower().endswith("conf/httpd_wkforms.conf"):
            print(f"  Ele aponta para outro arquivo. Para usar a copia acima, troque a linha por:  {linha}")
        print("  Se acabou de incluir ou alterar, reinicie o Apache do weKnow.")
    else:
        print()
        print("OBSERVACAO: o httpd.conf do weKnow ainda NAO tem o Include do wkforms.")
        print(f"  Arquivo: {os.path.join(conf, 'httpd.conf')}")
        print(f"  Acrescente no final a linha:  {linha}")
        print("  e reinicie o Apache do weKnow. Sem isso, http://<servidor>/wkforms/ nao abre.")
    return bool(includes)


def gerar_xml_servico(destino):
    """Usado pelo instalar_servico.bat: grava o XML do WinSW (wkforms-servico.exe), que roda o
    server.py como servico do Windows: inicio automatico (atrasado), sem precisar de login,
    reinicio automatico se o processo cair e log com rotacao por tamanho."""
    from xml.sax.saxutils import escape
    xml = f"""<service>
  <id>wkforms-v2</id>
  <name>weKnow - wkforms-v2</name>
  <description>Servico dos formularios do weKnow (wkforms-v2). Criado pelo instalar_servico.bat.</description>
  <executable>{escape(sys.executable)}</executable>
  <arguments>-u "{escape(os.path.join(BASE_DIR, "server.py"))}"</arguments>
  <workingdirectory>{escape(BASE_DIR)}</workingdirectory>
  <startmode>Automatic</startmode>
  <delayedAutoStart>true</delayedAutoStart>
  <onfailure action="restart" delay="10 sec"/>
  <onfailure action="restart" delay="30 sec"/>
  <onfailure action="restart" delay="60 sec"/>
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>15 sec</stoptimeout>
  <logpath>{escape(BASE_DIR)}</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>5120</sizeThreshold>
    <keepFiles>2</keepFiles>
  </log>
</service>
"""
    with open(destino, "w", encoding="utf-8") as f:
        f.write(xml)
    return 0


if __name__ == "__main__":
    if "--xml-servico" in sys.argv:
        sys.exit(gerar_xml_servico(sys.argv[sys.argv.index("--xml-servico") + 1]))
    if "--configurar-url" in sys.argv:
        sys.exit(configurar_url_publica())
    if "--configurar-apache" in sys.argv:
        i = sys.argv.index("--configurar-apache")
        apache_ok = configurar_apache(sys.argv[i + 1] if len(sys.argv) > i + 1 and sys.argv[i + 1].strip() else None)
        print()
        sys.exit(configurar_url_publica(apache_ok))
    main()
