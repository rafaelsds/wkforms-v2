{% if :barraFiltros = 'S'%}
  {% set p_tamanho = 'calc(100vh - 160px)' %}
{% else %}
  {% set p_tamanho = 'calc(100vh - 110px)' %}
{% endif %}

-- weKnow / DuckDB: tela de REGISTROS de um formulario dentro de um iframe.
-- :ID_FORM = id do formulario (parametro/filtro do weKnow). Ex.: '20261127163043'
-- Caminho relativo /wkforms/: o navegador usa o mesmo endereco do weKnow (IP, nome ou https),
-- pois o Apache do weKnow publica o wkforms em /wkforms/ (ver README).
-- Altura: parametro :barraFiltros do painel ('S' = painel com barra horizontal de filtros,
-- desconta tambem essa barra). Ajuste os px se sobrar ou faltar espaco.
SELECT '<iframe src="/wkforms/registro.html?id=' || :ID_FORM || '"'
    || ' style="width:100%;height:{{getVar("p_tamanho")}};min-height:400px;border:0;display:block"></iframe>' AS content
