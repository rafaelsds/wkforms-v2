-- weKnow / DuckDB: tela de CADASTRO DE FORMULARIO dentro de um iframe.
-- Caminho relativo /wkforms/: o navegador usa o mesmo endereco do weKnow (IP, nome ou https),
-- pois o Apache do weKnow publica o wkforms em /wkforms/ (ver README).
-- A altura vem do config.json (campo "altura_iframe").
SELECT '<iframe src="/wkforms/form.html"'
    || ' style="width:100%;height:' || altura_iframe || ';min-height:400px;border:0;display:block"></iframe>' AS content
FROM read_json('C:\Program Files\weKnow\wkforms-v2\config.json');
