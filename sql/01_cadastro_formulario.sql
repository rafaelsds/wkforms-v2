-- weKnow / DuckDB: tela de CADASTRO DE FORMULARIO dentro de um iframe.
-- A URL e a altura vem do config.json (campos "url_publica" e "altura_iframe").
SELECT '<iframe src="' || url_publica || '/form.html"'
    || ' style="width:100%;height:' || altura_iframe || ';min-height:400px;border:0;display:block"></iframe>' AS content
FROM read_json('C:\Program Files\weKnow\wkforms-v2\config.json');
