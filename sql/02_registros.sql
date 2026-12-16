-- weKnow / DuckDB: tela de REGISTROS de um formulario dentro de um iframe.
-- :ID_FORM = id do formulario (parametro/filtro do weKnow). Ex.: '20261127163043'
-- Altura: "altura_iframe_filtros" (config.json) desconta tambem a barra de filtros do painel.
-- Se o painel NAO tiver barra de filtros, troque por altura_iframe.
-- Caminho relativo /wkforms/: o navegador usa o mesmo endereco do weKnow (ver README).
SELECT '<iframe src="/wkforms/registro.html?id=' || :ID_FORM || '"'
    || ' style="width:100%;height:' || altura_iframe_filtros || ';min-height:400px;border:0;display:block"></iframe>' AS content
FROM read_json('C:\Program Files\weKnow\wkforms-v2\config.json');
