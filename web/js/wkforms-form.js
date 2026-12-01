/* Tela de cadastro de formulario (configuracao dos campos) */
(function () {
  'use strict';
  const { api, aviso, confirmar, h, icone, TIPOS_INPUT, TIPOS_DADO, DADO_PADRAO_POR_INPUT } = WK;
  const $ = id => document.getElementById(id);

  let form = null;        // formulario em edicao
  let existente = false;  // ja foi salvo no servidor?
  let alterado = false;

  // ------------------------------------------------------------ modelo
  function formVazio() {
    return { id: '', descricao: '', definicoes: { porPagina: 0, chavesUnicas: [] }, campos: [] };
  }

  function campoVazio() {
    const ordem = form.campos.reduce((m, c) => Math.max(m, Number(c.ordem) || 0), 0) + 1;
    return {
      ordem, titulo: '', nomeCampo: '', tipoInput: 'text', tipoDado: 'texto',
      obrigatorio: false, definicoes: definicoesVazias(),
    };
  }

  function definicoesVazias() {
    return {
      valorInicial: { fonte: 'nenhum', valor: '', metadado: '' },
      opcoes: { fonte: 'lista', valor: '', formId: '', campoValor: '', campoLabel: '', metadado: '' },
      somenteLeitura: false, oculto: false, unico: false,
      largura: '', casasDecimais: '', placeholder: '',
    };
  }

  /** Aceita configuracoes antigas/incompletas e completa com os padroes. */
  function normalizarForm(f) {
    const n = Object.assign(formVazio(), f);
    n.definicoes = Object.assign({ porPagina: 0 }, f.definicoes || {});
    n.definicoes.chavesUnicas = (n.definicoes.chavesUnicas || []).filter(Array.isArray).map(g => g.slice());
    n.campos = (f.campos || f.inputs || []).map(c => {
      const d = definicoesVazias();
      const dc = c.definicoes || {};
      return Object.assign({}, c, {
        tipoInput: c.tipoInput === 'email' ? 'text' : (c.tipoInput || 'text'),
        tipoDado: c.tipoDado || DADO_PADRAO_POR_INPUT[c.tipoInput] || 'texto',
        definicoes: Object.assign(d, dc, {
          valorInicial: Object.assign(d.valorInicial, dc.valorInicial || {}),
          opcoes: Object.assign(d.opcoes, dc.opcoes || {}),
        }),
      });
    });
    return n;
  }

  /** Gera o nome do campo CSV a partir do titulo: "Cód. Setor" -> "COD_SETOR" */
  function nomeCampoDeTitulo(t) {
    return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'C_$1').slice(0, 64);
  }

  function marcarAlterado(v = true) {
    alterado = v;
    $('infoAlterado').innerHTML = v ? '<span class="etiqueta aviso">alterações não salvas</span>' : '';
  }

  // ------------------------------------------------------------ render
  function render() {
    $('txtId').value = form.id;
    $('txtId').placeholder = existente ? '' : '(gerado ao salvar)';
    $('txtDescricao').value = form.descricao;
    $('txtPorPagina').value = Math.max(0, Number(form.definicoes.porPagina) || 0);
    $('btnExcluirForm').disabled = !existente;
    $('btnDuplicar').disabled = !existente;
    $('btnRegistros').disabled = !existente;
    $('ajudaId').textContent = existente
      ? `Arquivos: formularios/${form.id}.json (configuração) e dados/${form.id}.csv (registros).`
      : 'O id é gerado automaticamente ao salvar (AAAAMMDDHHMMSS) e vira o nome dos arquivos.';
    renderCampos();
  }

  function resumoDefinicoes(c) {
    const d = c.definicoes, partes = [];
    if (c.tipoInput === 'select') {
      const o = d.opcoes;
      partes.push('opções: ' + ({ lista: 'lista fixa', sql: o.metadado ? 'SQL metadado ' + o.metadado : 'SQL', form: 'form ' + (o.formId || '?'), js: 'JS' }[o.fonte] || o.fonte));
    }
    if (d.valorInicial.fonte !== 'nenhum') partes.push('inicial: ' + d.valorInicial.fonte.toUpperCase());
    if (d.somenteLeitura) partes.push('somente leitura');
    if (d.oculto) partes.push('oculto');
    if (d.unico) partes.push('único');
    return partes.join(' · ') || '—';
  }

  /** Troca o nome CSV do campo e atualiza as chaves unicas que o usam. */
  function trocarNome(c, novo) {
    const antigo = c.nomeCampo;
    c.nomeCampo = novo;
    if (antigo === novo) return;
    form.definicoes.chavesUnicas.forEach(g => { const k = g.indexOf(antigo); if (k >= 0 && antigo) g[k] = novo; });
    renderChaves();
  }

  /** Chaves unicas: cada grupo e uma combinacao de campos que nao pode se repetir nos registros. */
  function renderChaves() {
    const alvo = $('listaChaves');
    alvo.innerHTML = '';
    const grupos = form.definicoes.chavesUnicas;
    if (!grupos.length) {
      alvo.appendChild(h('div', { class: 'ajuda' }, 'Nenhuma. Use para impedir registros repetidos numa combinação de campos (ex.: DT_REFERENCIA + CD_BANCO + NR_CONTA).'));
      return;
    }
    grupos.forEach((g, i) => {
      const nomes = form.campos.map(c => c.nomeCampo).filter(Boolean);
      alvo.appendChild(h('div', { class: 'chave-grupo' },
        h('span', { class: 'chave-num' }, String(i + 1)),
        nomes.length ? nomes.map(n => h('button', {
          class: 'chave-chip' + (g.includes(n) ? ' marcado' : ''), type: 'button', title: g.includes(n) ? 'Clique para tirar da chave' : 'Clique para incluir na chave',
          onclick: () => {
            const k = g.indexOf(n);
            if (k >= 0) g.splice(k, 1); else g.push(n);
            marcarAlterado(); renderChaves();
          },
        }, n)) : h('span', { class: 'ajuda', style: 'margin:0' }, 'Cadastre os campos primeiro.'),
        h('span', { class: 'espaco' }),
        h('button', { class: 'btn icone pequeno perigo', title: 'Remover chave única', onclick: () => { grupos.splice(i, 1); marcarAlterado(); renderChaves(); } }, icone('lixo'))));
    });
  }

  function renderCampos() {
    renderChaves();
    const tbody = $('gradeCampos').tBodies[0];
    tbody.innerHTML = '';
    if (!form.campos.length) {
      tbody.appendChild(h('tr', {}, h('td', { colspan: 9, class: 'vazio' }, 'Nenhum campo. Clique em "Adicionar campo".')));
      return;
    }
    form.campos.forEach((c, i) => {
      const alterar = (prop, conv = v => v) => e => {
        c[prop] = conv(e.target.type === 'checkbox' ? e.target.checked : e.target.value);
        marcarAlterado();
      };
      const selTipoInput = h('select', {
        onchange: e => {
          c.tipoInput = e.target.value;
          c.tipoDado = DADO_PADRAO_POR_INPUT[c.tipoInput] || c.tipoDado;
          marcarAlterado(); renderCampos();
        },
      }, TIPOS_INPUT.map(([v, t]) => h('option', { value: v, selected: v === c.tipoInput }, t)));
      const selTipoDado = h('select', { onchange: alterar('tipoDado') },
        TIPOS_DADO.map(([v, t]) => h('option', { value: v, selected: v === c.tipoDado }, t)));
      const txtNome = h('input', { value: c.nomeCampo, maxlength: 64, placeholder: 'NOME_CAMPO', style: 'font-family:Consolas,monospace',
        oninput: e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_'); trocarNome(c, e.target.value); c._nomeManual = true; marcarAlterado(); } });
      const txtTitulo = h('input', { value: c.titulo, maxlength: 120, placeholder: 'Título exibido',
        oninput: e => {
          c.titulo = e.target.value;
          if (!c._nomeManual && !c._salvo) { trocarNome(c, nomeCampoDeTitulo(c.titulo)); txtNome.value = c.nomeCampo; }
          marcarAlterado();
        } });

      tbody.appendChild(h('tr', {},
        h('td', {}, h('input', { type: 'number', value: c.ordem, step: 'any', onchange: e => { c.ordem = e.target.value; marcarAlterado(); } })),
        h('td', {}, txtTitulo),
        h('td', {}, txtNome),
        h('td', {}, selTipoInput),
        h('td', {}, selTipoDado),
        h('td', {}, h('input', { type: 'number', min: 40, step: 10, value: c.definicoes.largura ?? '', placeholder: 'auto', title: 'Largura da coluna na tela de registros (px)',
          onchange: e => { c.definicoes.largura = e.target.value; marcarAlterado(); } })),
        h('td', { class: 'centro' }, h('input', { type: 'checkbox', checked: !!c.obrigatorio, onchange: alterar('obrigatorio') })),
        h('td', {},
          h('div', { style: 'display:flex; align-items:center; gap:6px' },
            h('button', { class: 'btn icone', title: 'Definições do campo', onclick: () => abrirDefinicoes(c) }, icone('engrenagem')),
            h('span', { class: 'ajuda', style: 'margin:0' }, resumoDefinicoes(c)))),
        h('td', { class: 'acoes' },
          h('button', { class: 'btn icone pequeno', title: 'Mover para cima', disabled: i === 0, onclick: () => mover(i, -1) }, icone('cima')),
          h('button', { class: 'btn icone pequeno', title: 'Mover para baixo', disabled: i === form.campos.length - 1, onclick: () => mover(i, 1) }, icone('baixo')),
          h('button', { class: 'btn icone pequeno perigo', title: 'Remover campo', onclick: () => removerCampo(i) }, icone('lixo')))));
    });
  }

  function mover(i, delta) {
    const j = i + delta;
    [form.campos[i], form.campos[j]] = [form.campos[j], form.campos[i]];
    form.campos.forEach((c, k) => { c.ordem = k + 1; });
    marcarAlterado(); renderCampos();
  }

  async function removerCampo(i) {
    const c = form.campos[i];
    if (c._salvo && !await confirmar(`Remover o campo "${c.titulo || c.nomeCampo}"?\n\nOs valores já gravados no CSV desta coluna são mantidos no arquivo, mas deixam de aparecer na tela.`, 'Remover')) return;
    form.campos.splice(i, 1);
    form.definicoes.chavesUnicas.forEach(g => { const k = g.indexOf(c.nomeCampo); if (k >= 0) g.splice(k, 1); });
    marcarAlterado(); renderCampos();
  }

  // ------------------------------------------------------------ modal de definicoes
  const AJUDA_METADADO = '<br><b>Id do metadado</b> (opcional): lê a base DuckDB que o weKnow gera para o metadado ' +
    '(pasta <code>duckdb</code>, arquivo <code>m_x_<b>ID</b>_data.duckdb</code>, usando o mais recente). Ela fica disponível como a tabela <code>metadado</code>.' +
    '<br>Ex.: <code>select CD_BANCO, DS_BANCO from metadado order by 2</code>' +
    '<br>Para usar outras bases na mesma consulta: <code>{metadado:128}</code>.';

  /** Campo "Id do metadado" (base .duckdb do weKnow) usado quando a fonte e SQL. */
  function campoMetadado(obj) {
    if (obj.metadado == null) obj.metadado = '';
    return h('div', { class: 'grupo', style: 'width:150px' }, h('label', { class: 'rotulo' }, 'Id do metadado'),
      h('input', { value: obj.metadado, inputmode: 'numeric', placeholder: 'ex.: 128', title: 'Opcional. Número depois do 2º "_" no nome do arquivo (m_462_128_... = 128)',
        oninput: e => { obj.metadado = e.target.value.replace(/\D/g, ''); e.target.value = obj.metadado; } }));
  }

  function abrirDefinicoes(c) {
    const d = JSON.parse(JSON.stringify(c.definicoes));
    const fundo = h('div', { class: 'modal-fundo' });
    const fechar = () => fundo.remove();

    // ---- valor inicial
    const vi = d.valorInicial;
    const ajudaVi = h('div', { class: 'ajuda' });
    const txtVi = h('textarea', { class: 'codigo', rows: 3, value: vi.valor, oninput: e => { vi.valor = e.target.value; } });
    const resVi = h('div', { class: 'resultado-teste' });
    const selVi = h('select', { onchange: e => { vi.fonte = e.target.value; atualizarVi(); } },
      [['nenhum', 'Nenhum'], ['fixo', 'Valor fixo'], ['js', 'JavaScript'], ['sql', 'SQL (DuckDB)']]
        .map(([v, t]) => h('option', { value: v, selected: v === vi.fonte }, t)));
    const btnTestVi = h('button', { class: 'btn', onclick: () => testar(vi.fonte, vi.valor, resVi, 'valor', vi.metadado) }, icone('play'), 'Testar');
    const grpMdVi = campoMetadado(vi);
    function atualizarVi() {
      txtVi.classList.toggle('oculto', vi.fonte === 'nenhum');
      grpMdVi.classList.toggle('oculto', vi.fonte !== 'sql');
      btnTestVi.classList.toggle('oculto', !['js', 'sql'].includes(vi.fonte));
      resVi.innerHTML = '';
      ajudaVi.innerHTML = {
        nenhum: 'O campo começa vazio ao clicar em <b>Novo</b>.',
        fixo: 'Texto usado como valor inicial. Datas no formato <code>2026-01-31</code>; booleano <code>true</code>/<code>false</code>.',
        js: 'Expressão ou corpo de função JavaScript. Ajudantes: <code>hoje()</code>, <code>agora()</code>, <code>hora()</code>, <code>inicioMes(n)</code>, <code>fimMes(n)</code>, <code>somarDias(n)</code>, <code>param(\'nome\')</code> (parâmetro da URL), <code>linhas</code> (registros atuais).<br>Ex.: <code>inicioMes()</code> · <code>return linhas.length + 1</code>',
        sql: 'Consulta DuckDB; o valor é a 1ª coluna da 1ª linha. Use <code>{dados:ID_FORM}</code> para ler o CSV de outro formulário.<br>Ex.: <code>select max(CAST(CD_SETOR AS INT)) + 1 from {dados:cad_setor}</code>' + AJUDA_METADADO,
      }[vi.fonte];
    }

    // ---- opcoes (select)
    const op = d.opcoes;
    const ajudaOp = h('div', { class: 'ajuda' });
    const txtOp = h('textarea', { class: 'codigo', rows: 5, value: op.valor, oninput: e => { op.valor = e.target.value; } });
    const resOp = h('div', { class: 'resultado-teste' });
    const txtOpForm = h('input', { value: op.formId, placeholder: 'id do formulário', oninput: e => { op.formId = e.target.value.trim(); } });
    const txtOpValor = h('input', { value: op.campoValor, placeholder: 'ex.: CD_SETOR', oninput: e => { op.campoValor = e.target.value.trim().toUpperCase(); } });
    const txtOpLabel = h('input', { value: op.campoLabel, placeholder: 'ex.: DS_SETOR', oninput: e => { op.campoLabel = e.target.value.trim().toUpperCase(); } });
    const blocoOpForm = h('div', { class: 'linha-campos' },
      h('div', { class: 'grupo' }, h('label', { class: 'rotulo' }, 'Formulário de origem'), txtOpForm),
      h('div', { class: 'grupo' }, h('label', { class: 'rotulo' }, 'Campo valor (código)'), txtOpValor),
      h('div', { class: 'grupo' }, h('label', { class: 'rotulo' }, 'Campo descrição'), txtOpLabel));
    const selOp = h('select', { onchange: e => { op.fonte = e.target.value; atualizarOp(); } },
      [['lista', 'Lista fixa'], ['form', 'Outro formulário (CSV)'], ['sql', 'SQL (DuckDB)'], ['js', 'JavaScript']]
        .map(([v, t]) => h('option', { value: v, selected: v === op.fonte }, t)));
    const btnTestOp = h('button', { class: 'btn', onclick: () => testarOpcoes() }, icone('play'), 'Testar');
    const grpMdOp = campoMetadado(op);
    function atualizarOp() {
      txtOp.classList.toggle('oculto', op.fonte === 'form');
      grpMdOp.classList.toggle('oculto', op.fonte !== 'sql');
      blocoOpForm.classList.toggle('oculto', op.fonte !== 'form');
      resOp.innerHTML = '';
      ajudaOp.innerHTML = {
        lista: 'Uma opção por linha no formato <code>código=descrição</code>.<br>Ex.:<br><code>1=Setor A</code><br><code>2=Setor B</code><br><code>3=Setor C</code>',
        form: 'Usa os registros já gravados de outro formulário como opções (ex.: um cadastro de setores).',
        sql: 'Consulta DuckDB: 1ª coluna = código, 2ª coluna = descrição. <code>{dados:ID_FORM}</code> lê o CSV de outro formulário. Use <code>$NOME_CAMPO</code> para filtrar pelo valor de outro campo da mesma linha (lista dependente).<br>Ex.: <code>select CD_SETOR, DS_SETOR from {dados:cad_setor} order by DS_SETOR</code>' + AJUDA_METADADO,
        js: 'Código JavaScript que retorna uma lista: <code>[[1,\'Setor A\'],[2,\'Setor B\']]</code> ou <code>[{valor:1,label:\'Setor A\'}]</code>. Disponível: <code>linha</code> (registro atual).',
      }[op.fonte];
    }
    async function testarOpcoes() {
      if (op.fonte === 'form') {
        if (!op.formId || !op.campoValor) return aviso('Informe o formulário e o campo valor.', 'erro');
        const sql = `select "${op.campoValor}", "${op.campoLabel || op.campoValor}" from {dados:${op.formId}}`;
        return testar('sql', sql, resOp, 'lista');
      }
      if (op.fonte === 'lista') return mostrarTabela(resOp, ['código', 'descrição'], WK.parseLista(op.valor).map(o => [o.valor, o.label]));
      return testar(op.fonte, op.valor, resOp, 'lista', op.metadado);
    }

    // ---- outras definicoes
    const chk = (prop, texto) => h('label', { style: 'display:flex; align-items:center; gap:6px; cursor:pointer' },
      h('input', { type: 'checkbox', checked: !!d[prop], onchange: e => { d[prop] = e.target.checked; } }), texto);
    const txt = (prop, rotulo, attrs = {}) => h('div', { class: 'grupo' }, h('label', { class: 'rotulo' }, rotulo),
      h('input', Object.assign({ value: d[prop] ?? '', oninput: e => { d[prop] = e.target.value; } }, attrs)));

    const modal = h('div', { class: 'modal' },
      h('header', {}, h('h3', {}, 'Definições — ' + (c.titulo || c.nomeCampo || 'novo campo')),
        h('button', { class: 'btn icone', title: 'Fechar', onclick: fechar }, icone('fechar'))),
      h('div', { class: 'corpo' },
        c.tipoInput === 'select' ? h('fieldset', {}, h('legend', {}, 'Opções da lista'),
          h('div', { class: 'linha-campos', style: 'margin-bottom:8px' }, h('div', { class: 'grupo' }, h('label', { class: 'rotulo' }, 'Fonte'), selOp), grpMdOp, btnTestOp),
          txtOp, blocoOpForm, ajudaOp, resOp) : null,
        h('fieldset', {}, h('legend', {}, 'Valor inicial (ao clicar em Novo)'),
          h('div', { class: 'linha-campos', style: 'margin-bottom:8px' }, h('div', { class: 'grupo' }, h('label', { class: 'rotulo' }, 'Fonte'), selVi), grpMdVi, btnTestVi),
          txtVi, ajudaVi, resVi),
        h('fieldset', {}, h('legend', {}, 'Comportamento'),
          h('div', { class: 'linha-campos' },
            c.tipoDado === 'decimal' ? txt('casasDecimais', 'Casas decimais', { type: 'number', min: 0, max: 10, style: 'width:120px' }) : null,
            c.tipoInput === 'number' && ['inteiro', 'decimal'].includes(c.tipoDado)
              ? h('label', { style: 'display:flex; align-items:center; gap:6px; cursor:pointer; align-self:flex-end; padding-bottom:7px', title: 'Só na tela: o CSV continua gravando 1234.56' },
                h('input', { type: 'checkbox', checked: d.milhar ?? (c.tipoDado === 'decimal'), onchange: e => { d.milhar = e.target.checked; } }),
                'Separador de milhar (1.234,56)')
              : null,
            txt('placeholder', 'Texto de ajuda (placeholder)', { style: 'width:240px' })),
          h('div', { class: 'linha-campos', style: 'margin-top:12px; gap:20px' },
            chk('somenteLeitura', 'Somente leitura'), chk('oculto', 'Oculto na tabela'), chk('unico', 'Valor único (não repetir)')))),
      h('footer', {},
        h('button', { class: 'btn', onclick: fechar }, 'Cancelar'),
        h('button', { class: 'btn primario', onclick: () => { c.definicoes = d; marcarAlterado(); renderCampos(); fechar(); } }, 'Aplicar')));

    fundo.appendChild(modal);
    document.body.appendChild(fundo);
    atualizarVi(); atualizarOp();
  }

  async function testar(fonte, codigo, alvo, modo, metadado) {
    alvo.innerHTML = '<div class="ajuda">Executando...</div>';
    try {
      if (fonte === 'sql') {
        const r = await api('/sql/testar', { body: { sql: codigo, metadado: metadado || '' } });
        if (modo === 'valor') {
          alvo.innerHTML = '';
          alvo.appendChild(h('div', { class: 'ajuda' }, 'Valor: ', h('code', {}, r.linhas.length ? String(r.linhas[0][0]) : '(vazio)')));
        } else mostrarTabela(alvo, r.colunas, r.linhas);
      } else if (fonte === 'js') {
        const v = WK.executarJs(codigo, { linha: {}, linhas: [] });
        alvo.innerHTML = '';
        if (modo === 'valor') alvo.appendChild(h('div', { class: 'ajuda' }, 'Valor: ', h('code', {}, String(v ?? '(vazio)'))));
        else mostrarTabela(alvo, ['código', 'descrição'], WK.normalizarOpcoes(v).map(o => [o.valor, o.label]));
      } else {
        alvo.innerHTML = '';
      }
    } catch (e) {
      alvo.innerHTML = '';
      alvo.appendChild(h('div', { class: 'ajuda', style: 'color:var(--perigo)' }, e.message));
    }
  }

  function mostrarTabela(alvo, colunas, linhas) {
    alvo.innerHTML = '';
    alvo.appendChild(h('div', { class: 'ajuda' }, linhas.length + ' linha(s)' + (linhas.length > 50 ? ' — exibindo 50' : '')));
    alvo.appendChild(h('div', { class: 'tabela-wrap' }, h('table', { class: 'grade' },
      h('thead', {}, h('tr', {}, colunas.map(c => h('th', {}, c)))),
      h('tbody', {}, linhas.slice(0, 50).map(l => h('tr', {}, l.map(v => h('td', {}, String(v)))))))));
  }

  // ------------------------------------------------------------ acoes
  function gerarId(d) {
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }

  function validar() {
    const erros = [];
    if (!form.descricao.trim()) erros.push('Informe a descrição.');
    if (!form.campos.length) erros.push('Adicione ao menos um campo.');
    const nomes = new Set();
    form.campos.forEach((c, i) => {
      const ref = `Campo ${i + 1}${c.titulo ? ' (' + c.titulo + ')' : ''}`;
      if (!c.titulo.trim()) erros.push(`${ref}: informe o título.`);
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(c.nomeCampo)) erros.push(`${ref}: nome do campo CSV inválido.`);
      if (nomes.has(c.nomeCampo)) erros.push(`${ref}: nome "${c.nomeCampo}" repetido.`);
      nomes.add(c.nomeCampo);
      if (c.tipoInput === 'select') {
        const o = c.definicoes.opcoes;
        if (o.fonte === 'form' && (!o.formId || !o.campoValor)) erros.push(`${ref}: informe o formulário e o campo valor das opções.`);
        if (o.fonte !== 'form' && !String(o.valor).trim()) erros.push(`${ref}: defina as opções da lista.`);
      }
    });
    form.definicoes.chavesUnicas.forEach((g, i) => {
      if (!g.length) erros.push(`Chave única ${i + 1}: marque ao menos um campo (ou remova a chave).`);
      g.forEach(n => { if (!nomes.has(n)) erros.push(`Chave única ${i + 1}: o campo "${n}" não existe.`); });
    });
    return erros;
  }

  function paraSalvar() {
    const f = JSON.parse(JSON.stringify(form));
    f.campos.forEach(c => {
      delete c._nomeManual; delete c._salvo;
      c.ordem = Number(c.ordem) || 0;
      delete c.tamanho;
      c.definicoes.largura = c.definicoes.largura === '' || c.definicoes.largura == null ? '' : Number(c.definicoes.largura);
      if (c.tipoInput !== 'select') c.definicoes.opcoes = { fonte: 'lista', valor: '', formId: '', campoValor: '', campoLabel: '' };
    });
    return f;
  }

  async function salvar() {
    form.descricao = $('txtDescricao').value;
    form.definicoes.porPagina = Math.max(0, Math.floor(Number($('txtPorPagina').value) || 0));
    const erros = validar();
    if (erros.length) return aviso(erros.slice(0, 6).join('\n'), 'erro');

    if (!existente) {
      // id automatico AAAAMMDDHHMMSS; se ja existir (mesmo segundo), avanca 1 segundo
      const ids = new Set((await api('/forms')).map(f => f.id));
      const d = new Date();
      do { form.id = gerarId(d); d.setSeconds(d.getSeconds() + 1); } while (ids.has(form.id));
    }
    try {
      const r = await api('/forms/' + encodeURIComponent(form.id), { body: paraSalvar() });
      form._versao = r.versao;
      existente = true;
      form.campos.forEach(c => { c._salvo = true; });
      marcarAlterado(false);
      aviso('Formulário salvo.', 'sucesso');
      history.replaceState(null, '', '?id=' + encodeURIComponent(form.id));
      await carregarLista(form.id);
      render();
    } catch (e) {
      aviso(e.message, 'erro');
    }
  }

  /** Gera um novo formulario (novo id) com a mesma configuracao do que esta na tela. Os registros nao sao copiados. */
  async function duplicar() {
    if (!existente) return;
    const origem = form.descricao || form.id;
    if (!await confirmar(`Criar um novo formulário a partir de "${origem}"?
Só a configuração é copiada (os registros não).`, 'Duplicar')) return;
    form.descricao = $('txtDescricao').value;
    form.definicoes.porPagina = Math.max(0, Math.floor(Number($('txtPorPagina').value) || 0));
    const copia = JSON.parse(JSON.stringify(form));
    copia.id = '';
    copia.descricao = (copia.descricao || origem) + ' (cópia)';
    delete copia._versao; delete copia.versao; delete copia.atualizadoEm;
    copia.campos.forEach(c => { c._salvo = false; });
    form = copia;
    existente = false;
    marcarAlterado(true);
    render();
    await salvar();
    if (existente) $('txtDescricao').select();
  }

  async function abrir(id) {
    if (alterado && !await confirmar('Há alterações não salvas. Descartar?', 'Descartar')) {
      $('selForm').value = existente ? form.id : '';
      return;
    }
    if (!id) return novo(true);
    try {
      form = normalizarForm(await api('/forms/' + encodeURIComponent(id)));
      form.campos.forEach(c => { c._salvo = true; });
      existente = true;
      marcarAlterado(false);
      history.replaceState(null, '', '?id=' + encodeURIComponent(id));
      render();
    } catch (e) {
      aviso(e.message, 'erro');
      if (!form) novo(true);
    }
  }

  async function novo(semPerguntar) {
    if (!semPerguntar && alterado && !await confirmar('Há alterações não salvas. Descartar?', 'Descartar')) return;
    form = formVazio();
    existente = false;
    form.campos.push(campoVazio());
    marcarAlterado(false);
    $('selForm').value = '';
    history.replaceState(null, '', location.pathname);
    render();
    $('txtDescricao').focus();
  }

  async function excluir() {
    if (!existente) return;
    if (!await confirmar(`Excluir o formulário "${form.descricao}" (${form.id})?\n\nUma cópia fica na pasta backup. O CSV de registros não é apagado.`, 'Excluir')) return;
    try {
      await api('/forms/' + encodeURIComponent(form.id), { method: 'DELETE' });
      aviso('Formulário excluído.', 'sucesso');
      marcarAlterado(false);
      await carregarLista();
      novo(true);
    } catch (e) { aviso(e.message, 'erro'); }
  }

  function mostrarTexto(titulo, texto, ajuda) {
    const fundo = h('div', { class: 'modal-fundo' });
    const area = h('textarea', { class: 'codigo', rows: 22, readOnly: true, value: texto });
    fundo.appendChild(h('div', { class: 'modal' },
      h('header', {}, h('h3', {}, titulo), h('button', { class: 'btn icone', onclick: () => fundo.remove() }, icone('fechar'))),
      h('div', { class: 'corpo' }, ajuda ? h('div', { class: 'ajuda', html: ajuda }) : null, area),
      h('footer', {}, h('button', { class: 'btn', onclick: () => { area.select(); navigator.clipboard?.writeText(texto); aviso('Copiado.'); } }, icone('copiar'), 'Copiar'))));
    document.body.appendChild(fundo);
  }


  /** SQL DuckDB para ler o CSV do formulario com os tipos corretos (para usar em paineis do weKnow). */
  async function verSql() {
    const st = await api('/status');
    const tipoSql = c => ({
      inteiro: 'BIGINT', data: 'DATE', datahora: 'TIMESTAMP', hora: 'TIME', booleano: 'BOOLEAN',
      decimal: c.definicoes.casasDecimais !== '' && c.definicoes.casasDecimais != null ? `DECIMAL(18,${Number(c.definicoes.casasDecimais)})` : 'DOUBLE',
    }[c.tipoDado] || 'VARCHAR');
    const sep = /\\/.test(st.dirDados) ? '\\' : '/';
    const caminho = (st.dirDados + sep + form.id + '.csv').replace(/'/g, "''");
    const colunas = form.campos.map(c => `        '${c.nomeCampo}': '${tipoSql(c)}'`).join(',\n');
    const sql = `-- ${form.descricao}\nSELECT *\nFROM read_csv('${caminho}',\n    delim = '${st.delimitador}', header = true, auto_detect = false,\n    columns = {\n${colunas}\n    })`;
    mostrarTexto('SQL para ler os registros (DuckDB)', sql,
      'Use esta consulta no weKnow para ler os registros. Os tipos são definidos pelo <b>tipo dado</b> de cada campo — evita que o DuckDB adivinhe errado (ex.: "F" virar booleano).');
  }

  async function carregarLista(selecionar) {
    try {
      const lista = await api('/forms');
      const sel = $('selForm');
      sel.innerHTML = '';
      sel.appendChild(h('option', { value: '' }, lista.length ? '— abrir formulário —' : '(nenhum formulário salvo)'));
      lista.forEach(f => sel.appendChild(h('option', { value: f.id }, f.descricao || f.id)));
      sel.value = selecionar || '';
    } catch (e) { aviso(e.message, 'erro'); }
  }

  // ------------------------------------------------------------ inicio
  function montarBotoes() {
    const rotular = (id, ic, texto) => { const b = $(id); b.append(icone(ic), texto); };
    rotular('btnNovoForm', 'novo', 'Novo');
    rotular('btnSalvar', 'salvar', 'Salvar');
    rotular('btnDuplicar', 'copiar', 'Duplicar');
    rotular('btnExcluirForm', 'lixo', 'Excluir');
    rotular('btnRegistros', 'tabela', 'Registros');
    rotular('btnSql', 'tabela', 'SQL');
    rotular('btnAddCampo', 'novo', 'Adicionar campo');
    rotular('btnAddChave', 'novo', 'Chave única');

    WK.comboPesquisa($('selForm'));
    $('selForm').addEventListener('change', e => abrir(e.target.value));
    $('btnNovoForm').addEventListener('click', () => novo());
    $('btnSalvar').addEventListener('click', salvar);
    $('btnDuplicar').addEventListener('click', duplicar);
    $('btnExcluirForm').addEventListener('click', excluir);
    $('btnSql').addEventListener('click', () => verSql().catch(e => aviso(e.message, 'erro')));
    $('btnRegistros').addEventListener('click', () => {
      if (alterado) aviso('Salve o formulário para ver as alterações nos registros.');
      location.href = 'registro.html?id=' + encodeURIComponent(form.id) + '&voltar=1';
    });
    $('btnAddChave').addEventListener('click', () => {
      form.definicoes.chavesUnicas.push([]);
      marcarAlterado(); renderChaves();
    });
    $('btnAddCampo').addEventListener('click', () => {
      form.campos.push(campoVazio());
      marcarAlterado(); renderCampos();
      const linhas = $('gradeCampos').tBodies[0].rows;
      linhas[linhas.length - 1].cells[1].querySelector('input').focus();
    });
    $('txtDescricao').addEventListener('input', e => { form.descricao = e.target.value; marcarAlterado(); });
    $('txtPorPagina').addEventListener('input', () => marcarAlterado());

    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(); }
    });
    window.addEventListener('beforeunload', e => { if (alterado) { e.preventDefault(); e.returnValue = ''; } });
  }

  async function iniciar() {
    montarBotoes();
    const id = WK.parametroUrl('id');
    await carregarLista(id);
    if (id) await abrir(id); else novo(true);
  }

  iniciar();
})();
