-- weKnow / DuckDB: usar os dados gravados por um formulario em outros paineis.
-- Troque 'cad_setor' pelo id do formulario.
SELECT *
FROM read_csv('C:\Program Files\weKnow\wkforms-v2\dados\cad_setor.csv',
              delim = ';', header = true, all_varchar = false);
