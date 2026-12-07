/* Tela de registros: lista/edicao dos dados de um formulario (CSV) */
(function () {
  'use strict';
  const { api, aviso, confirmar, h, icone } = WK;
  const $ = id => document.getElementById(id);

  const idForm = WK.parametroUrl('id');
  let form = null;
  let campos = [];        // campos do formulario (ordenados)
  let visiveis = [];      // campos exibidos na tabela
  let registros = [];     // { dados, original, estado: ''|'novo'|'alterado'|'excluido', erros:Set }
  let versao = null;
  let pagina = 0;
  let filtro = '';
  let ordem = { campo: null, dir: 1 };
  let seq = 0;

  // ------------------------------------------------------------ opcoes de select
  const cacheOpcoes = new Map();     // chave -> [{valor,label}] | Promise

  /** Retorna as opcoes ja carregadas (ou null se ainda carregando) e dispara a carga se preciso. */
  function opcoesDe(campo, linha) {
    const o = campo.definicoes.opcoes;
    if (o.fonte === 'lista') return WK.parseLista(o.valor);
    if (o.fonte === 'js') {
      try { return WK.normalizarOpcoes(WK.executarJs(o.valor, { linha: linha || {}, linhas: dadosAtivos() })); }
      catch (e) { console.error(e); return []; }
    }
    let chave, carregar;
    if (o.fonte === 'form') {
      chave = 'form:' + o.formId + ':' + o.campoValor + ':' + o.campoLabel;
      carregar = async () => {
        const r = await api('/dados/' + encodeURIComponent(o.formId));
        return r.linhas.map(l => ({ valor: l[o.campoValor] ?? '', label: l[o.campoLabel || o.campoValor] ?? '' }))
          .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
      };
    } else { // sql
      const params = {};
      WK.parametrosSql(o.valor).forEach(p => { params[p] = WK.valorParametro(linha, p); });
      chave = 'sql:' + campo.nomeCampo + ':' + JSON.stringify(params);
      carregar = async () => {
        const r = await api(`/sql/${encodeURIComponent(idForm)}/${encodeURIComponent(campo.nomeCampo)}/opcoes`, { body: { params } });
        return WK.normalizarOpcoes(r.linhas);
      };
    }
    const atual = cacheOpcoes.get(chave);
    if (Array.isArray(atual)) return atual;
    if (!atual) {
      cacheOpcoes.set(chave, carregar()
        .then(lista => { cacheOpcoes.set(chave, lista); renderTabela(); })
        .catch(e => { cacheOpcoes.set(chave, []); aviso(`Opções de "${campo.titulo}": ${e.message}`, 'erro'); }));
    }
    return null;
  }

  /** Campos select cujo SQL usa $CAMPO_ALTERADO devem ser recarregados ao mudar esse campo. */
  function dependentes(nomeCampo) {
    return campos.filter(c => c.tipoInput === 'select' && (
      (c.definicoes.opcoes.fonte === 'sql' && WK.parametrosSql(c.definicoes.opcoes.valor).some(p => p.toUpperCase() === nomeCampo.toUpperCase())) ||
      (c.definicoes.opcoes.fonte === 'js' && /\blinha\b/.test(c.definicoes.opcoes.valor))));
  }

  // ------------------------------------------------------------ valores
  const ativos = () => registros.filter(r => r.estado !== 'excluido');
  const dadosAtivos = () => ativos().map(r => r.dados);

  /** Datas/hora no CSV ficam "AAAA-MM-DD HH:MM"; o input usa "T". */
  // Mes/ano: a tela mostra 12/2026 (input "2026-12") e o CSV grava a data do dia 1: 2026-12-01.
  const paraInput = (c, v) => {
    if (c.tipoInput === 'datetime-local') return String(v || '').replace(' ', 'T').slice(0, 16);
    if (c.tipoInput === 'month') return String(v || '').slice(0, 7);
    return v ?? '';
  };
  function mesParaCsv(v) {
    const s = String(v || '').trim();
    let m = s.match(/^(\d{4})-(\d{1,2})(-\d{1,2})?$/);           // 2026-12 / 2026-12-15
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-01`;
    m = s.match(/^(\d{1,2})\/(\d{4})$/);                          // 12/2026 (navegador sem seletor de mes)
    if (m) return `${m[2]}-${m[1].padStart(2, '0')}-01`;
    return s;                                                      // invalido: a validacao de data aponta
  }
  const paraCsv = (c, v) => {
    if (c.tipoInput === 'datetime-local') return String(v || '').replace('T', ' ');
    if (c.tipoInput === 'month') return mesParaCsv(v);
    return v;
  };

  // ------------------------------------------------------------ numeros (so visual: o CSV continua 1234.56)
  const NUM_VALIDO = /^-?\d+(\.\d+)?$/;
  const casasDe = c => (c.definicoes.casasDecimais !== '' && c.definicoes.casasDecimais != null ? Number(c.definicoes.casasDecimais) : null);
  /** Separador de milhar: padrao ligado para decimal e desligado para inteiro (codigos, contas...). */
  const usaMilhar = c => c.definicoes.milhar ?? (c.tipoDado === 'decimal');

  /** "1234.5" -> "1.234,50" (pt-BR). Valor invalido aparece como esta, para a validacao apontar. */
  function formatarNumero(c, v) {
    const s = String(v ?? '').trim();
    if (!NUM_VALIDO.test(s)) return s;
    const decimais = (s.split('.')[1] || '').length;
    const casas = casasDe(c);
    return Number(s).toLocaleString('pt-BR', {
      useGrouping: usaMilhar(c),
      minimumFractionDigits: casas ?? decimais,
      maximumFractionDigits: Math.max(casas ?? 0, decimais),
    });
  }
  /** Texto para edicao (sem milhar, virgula decimal): "1234.5" -> "1234,5". */
  const numeroEditavel = v => (NUM_VALIDO.test(String(v ?? '').trim()) ? String(v).trim().replace('.', ',') : String(v ?? ''));
  /** Digitado -> CSV. Virgula e o decimal; "1.234" (grupos de 3) e milhar; "1.5" ainda vale como decimal. */
  function lerNumero(t) {
    let s = String(t ?? '').replace(/\s/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return NUM_VALIDO.test(s) ? s : String(t ?? '').trim();
  }

  function textoExibicao(c, linha) {
    const v = linha[c.nomeCampo] ?? '';
    if (c.tipoInput === 'select') {
      const ops = opcoesDe(c, linha);
      const o = ops && ops.find(x => x.valor === String(v));
      return o ? o.label + ' ' + v : v;
    }
    if (c.tipoInput === 'number') return formatarNumero(c, v);
    if (c.tipoInput === 'month' && /^\d{4}-\d{2}/.test(v)) return v.slice(5, 7) + '/' + v.slice(0, 4);
    return v;
  }

  async function valorInicial(c, novaLinha) {
    const vi = c.definicoes.valorInicial;
    try {
      if (vi.fonte === 'fixo') return vi.valor;
      if (vi.fonte === 'js') return WK.executarJs(vi.valor, { linha: novaLinha, linhas: dadosAtivos() }) ?? '';
      if (vi.fonte === 'sql') {
        const params = {};
        WK.parametrosSql(vi.valor).forEach(p => { params[p] = WK.valorParametro(novaLinha, p); });
        const r = await api(`/sql/${encodeURIComponent(idForm)}/${encodeURIComponent(c.nomeCampo)}/valorInicial`, { body: { params } });
        return r.linhas.length ? r.linhas[0][0] : '';
      }
    } catch (e) {
      aviso(`Valor inicial de "${c.titulo}": ${e.message}`, 'erro');
    }
    return c.tipoInput === 'checkbox' ? 'false' : '';
  }

  // ------------------------------------------------------------ estado
  function atualizarEstado(r) {
    if (r.estado === 'novo' || r.estado === 'excluido') return;
    const mudou = Object.keys(r.dados).some(k => String(r.dados[k] ?? '') !== String(r.original[k] ?? ''));
    r.estado = mudou ? 'alterado' : '';
  }

  function pendencias() {
    return registros.filter(r => r.estado && !(r.estado === 'excluido' && !r.original)).length;
  }

  function atualizarInfo() {
    const n = pendencias();
    $('infoAlterado').innerHTML = n ? `<span class="etiqueta aviso">${n} alteração(ões) não salva(s)</span>` : '';
  }

  // ------------------------------------------------------------ render
  function renderCabecalho() {
    const thead = $('grade').tHead;
    thead.innerHTML = '';
    thead.appendChild(h('tr', {},
      h('th', { style: 'width:1%' }),
      visiveis.map(c => {
        const seta = ordem.campo === c.nomeCampo ? (ordem.dir > 0 ? ' ▲' : ' ▼') : '';
        return h('th', {
          class: 'ordenavel', title: c.nomeCampo,
          style: c.definicoes.largura ? `min-width:${c.definicoes.largura}px; width:${c.definicoes.largura}px` : null,
          onclick: () => { ordem = { campo: c.nomeCampo, dir: ordem.campo === c.nomeCampo ? -ordem.dir : 1 }; renderCabecalho(); renderTabela(); },
        }, c.titulo, c.obrigatorio ? h('span', { class: 'obrig' }, '*') : null, seta);
      })));
  }

  function linhasFiltradas() {
    let lista = registros.map((r, i) => ({ r, i }));
    if (filtro) {
      const f = filtro.toLowerCase();
      lista = lista.filter(({ r }) => r.estado === 'novo' ||
        campos.some(c => String(textoExibicao(c, r.dados)).toLowerCase().includes(f)));
    }
    if (ordem.campo) {
      const c = campos.find(x => x.nomeCampo === ordem.campo);
      const numerico = c && ['inteiro', 'decimal'].includes(c.tipoDado);
      lista.sort((a, b) => {
        if ((a.r.estado === 'novo') !== (b.r.estado === 'novo')) return a.r.estado === 'novo' ? -1 : 1;
        const va = c.tipoInput === 'select' ? textoExibicao(c, a.r.dados) : a.r.dados[c.nomeCampo] ?? '';
        const vb = c.tipoInput === 'select' ? textoExibicao(c, b.r.dados) : b.r.dados[c.nomeCampo] ?? '';
        const cmp = numerico && va !== '' && vb !== '' ? Number(va) - Number(vb)
          : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true });
        return cmp * ordem.dir;
      });
    } else {
      // sem ordenacao escolhida: novos primeiro, depois a ordem do arquivo
      lista.sort((a, b) => (b.r.estado === 'novo') - (a.r.estado === 'novo') || (a.r.estado === 'novo' ? b.i - a.i : a.i - b.i));
    }
    return lista;
  }

  /** Registros por pagina; 0 (ou vazio) = todos numa pagina so. */
  function tamanhoPagina(lista) {
    const n = Math.floor(Number(form.definicoes?.porPagina) || 0);
    return n > 0 ? n : Math.max(1, lista.length);
  }

  function renderTabela() {
    const tbody = $('grade').tBodies[0];
    const foco = document.activeElement && tbody.contains(document.activeElement)
      ? { id: document.activeElement.closest('tr')?.dataset.id, campo: document.activeElement.dataset.campo } : null;

    const lista = linhasFiltradas();
    const porPagina = tamanhoPagina(lista);
    const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
    pagina = Math.min(pagina, paginas - 1);
    const fatia = lista.slice(pagina * porPagina, (pagina + 1) * porPagina);

    tbody.innerHTML = '';
    if (!fatia.length) {
      tbody.appendChild(h('tr', {}, h('td', { colspan: visiveis.length + 1, class: 'vazio' },
        registros.length ? 'Nenhum registro encontrado para a pesquisa.' : 'Nenhum registro. Clique em "Novo" para incluir.')));
    }
    for (const { r } of fatia) tbody.appendChild(renderLinha(r));

    $('infoTotal').textContent = `${ativos().length} registro(s)` + (filtro ? ` · ${lista.length} na pesquisa` : '');
    $('infoPagina').textContent = `Página ${pagina + 1} de ${paginas}`;
    $('btnPagAnt').disabled = pagina === 0;
    $('btnPagProx').disabled = pagina >= paginas - 1;
    const comPaginas = paginas > 1;
    ['btnPagAnt', 'infoPagina', 'btnPagProx'].forEach(id => { $(id).style.display = comPaginas ? '' : 'none'; });
    atualizarInfo();

    if (foco && foco.id) {
      const el = tbody.querySelector(`tr[data-id="${foco.id}"] [data-campo="${foco.campo}"]`);
      if (el) el.focus();
    }
  }

  function renderLinha(r) {
    const tr = h('tr', { class: r.estado, 'data-id': r.id });
    const bloqueado = r.estado === 'excluido';
    tr.appendChild(celulaAcoes(r));
    for (const c of visiveis) {
      const el = criarInput(c, r, bloqueado);
      const campoEl = el.matches('[data-campo]') ? el : el.querySelector('[data-campo]');
      if (r.erros?.has(c.nomeCampo)) campoEl.classList.add('invalido');
      tr.appendChild(h('td', { class: c.tipoInput === 'checkbox' ? 'centro' : null }, el));
    }
    return tr;
  }

  function celulaAcoes(r) {
    return h('td', { class: 'acoes' },
      r.estado === 'excluido' || r.estado === 'alterado'
        ? h('button', { class: 'btn icone pequeno', title: 'Desfazer', onclick: () => desfazer(r) }, icone('desfazer'))
        : null,
      r.estado !== 'excluido'
        ? h('button', { class: 'btn icone pequeno perigo', title: r.estado === 'novo' ? 'Remover' : 'Excluir', onclick: () => excluir(r) }, icone('lixo'))
        : null);
  }

  function criarInput(c, r, bloqueado) {
    const d = c.definicoes;
    const valor = r.dados[c.nomeCampo] ?? '';
    const somenteLeitura = bloqueado || d.somenteLeitura;
    let el, combo = null;

    const aoMudar = v => {
      r.dados[c.nomeCampo] = paraCsv(c, v);
      r.erros?.delete(c.nomeCampo);
      el.classList.remove('invalido');
      atualizarEstado(r);
      atualizarInfo();
      // atualiza so a propria linha (sem redesenhar a tabela, para nao perder o cursor)
      const tr = el.closest('tr');
      tr.className = r.estado;
      tr.cells[0].replaceWith(celulaAcoes(r));
      for (const dep of dependentes(c.nomeCampo)) {
        const pos = visiveis.indexOf(dep);
        if (pos >= 0) tr.cells[pos + 1].replaceChildren(criarInput(dep, r, false));
      }
    };

    if (c.tipoInput === 'select') {
      const ops = opcoesDe(c, r.dados);
      const sel = h('select', { disabled: somenteLeitura, onchange: e => aoMudar(e.target.value) },
        h('option', { value: '' }, ops === null ? 'carregando...' : (d.placeholder || 'pesquisar...')));
      (ops || []).forEach(o => sel.appendChild(h('option', { value: o.valor, selected: o.valor === String(valor) }, o.label)));
      if (valor !== '' && !(ops || []).some(o => o.valor === String(valor))) {
        sel.appendChild(h('option', { value: valor, selected: true }, ops === null ? valor : `${valor} (não encontrado)`));
      }
      // lista com pesquisa (o select fica escondido dentro do combo)
      combo = WK.comboPesquisa(sel, { permitirVazio: true });
      el = combo.input;
    } else if (c.tipoInput === 'checkbox') {
      el = h('input', { type: 'checkbox', checked: String(valor).toLowerCase() === 'true', disabled: somenteLeitura,
        onchange: e => aoMudar(e.target.checked ? 'true' : 'false') });
    } else if (c.tipoInput === 'textarea') {
      el = h('textarea', { rows: 1, value: valor, readOnly: somenteLeitura, placeholder: d.placeholder || null,
        oninput: e => aoMudar(e.target.value) });
    } else if (c.tipoInput === 'number') {
      // texto formatado (1.234,56) fora do foco; ao editar mostra 1234,56; grava 1234.56
      el = h('input', { type: 'text', inputmode: c.tipoDado === 'inteiro' ? 'numeric' : 'decimal', value: formatarNumero(c, valor),
        readOnly: somenteLeitura, placeholder: d.placeholder || null, style: 'text-align:right', autocomplete: 'off',
        oninput: e => aoMudar(lerNumero(e.target.value)),
        onfocus: e => { if (!somenteLeitura) { e.target.value = numeroEditavel(r.dados[c.nomeCampo]); e.target.select(); } },
        onblur: e => { e.target.value = formatarNumero(c, r.dados[c.nomeCampo]); } });
    } else {
      el = h('input', { type: c.tipoInput, value: paraInput(c, valor), readOnly: somenteLeitura, placeholder: d.placeholder || null,
        oninput: e => aoMudar(e.target.value) });
    }
    el.dataset.campo = c.nomeCampo;
    const no = combo ? combo.caixa : el;
    if (d.largura) no.style.minWidth = d.largura + 'px';
    return no;
  }

  // ------------------------------------------------------------ acoes
  async function novo() {
    const linha = {};
    for (const c of campos) linha[c.nomeCampo] = c.tipoInput === 'checkbox' ? 'false' : '';
    for (const c of campos) {   // na ordem dos campos: um valor inicial pode usar os anteriores
      if (c.definicoes.valorInicial.fonte !== 'nenhum') {
        const v = String(await valorInicial(c, linha) ?? '');
        linha[c.nomeCampo] = c.tipoInput === 'month' ? mesParaCsv(v) : v;   // mes/ano sempre dia 01
      }
    }
    const r = { id: ++seq, dados: linha, original: null, estado: 'novo' };
    registros.push(r);
    pagina = 0;
    renderTabela();
    // foca o primeiro campo editavel ainda vazio (os ja preenchidos pelo valor inicial ficam para depois)
    const editaveis = [...$('grade').tBodies[0].querySelectorAll(`tr[data-id="${r.id}"] input:not([readonly]):not([type=checkbox]), tr[data-id="${r.id}"] select:not(:disabled), tr[data-id="${r.id}"] textarea:not([readonly])`)];
    const visiveisEd = editaveis.filter(el => el.offsetParent !== null);  // ignora o select escondido do combo
    const alvo = visiveisEd.find(el => !el.value) || visiveisEd[0];
    if (alvo) alvo.focus();
  }

  function excluir(r) {
    if (r.estado === 'novo') registros.splice(registros.indexOf(r), 1);
    else { r.dados = Object.assign({}, r.original); r.estado = 'excluido'; r.erros = null; }
    renderTabela();
  }

  function desfazer(r) {
    r.dados = Object.assign({}, r.original);
    r.estado = '';
    r.erros = null;
    renderTabela();
  }

  function validar() {
    const erros = [];
    const lista = ativos();
    const unicos = campos.filter(c => c.definicoes.unico);
    const vistos = Object.fromEntries(unicos.map(c => [c.nomeCampo, new Map()]));
    for (const r of lista) {
      r.erros = new Set();
      for (const c of campos) {
        const v = String(r.dados[c.nomeCampo] ?? '').trim();
        const erro = msg => { r.erros.add(c.nomeCampo); erros.push(`${c.titulo}: ${msg}`); };
        if (c.obrigatorio && (v === '' || (c.tipoInput === 'checkbox' && v !== 'true' && c.tipoDado !== 'booleano'))) { erro('obrigatório.'); continue; }
        if (v === '') continue;
        if (c.tipoDado === 'inteiro' && !/^-?\d+$/.test(v)) erro(`"${v}" não é um número inteiro.`);
        else if (c.tipoDado === 'decimal' && !/^-?\d+(\.\d+)?$/.test(v)) erro(`"${v}" não é um número válido.`);
        else if (c.tipoDado === 'data' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) erro(`"${v}" não é uma data válida.`);
        if (c.definicoes.unico) {
          const mapa = vistos[c.nomeCampo];
          if (mapa.has(v)) { erro(`valor "${v}" repetido.`); mapa.get(v).erros.add(c.nomeCampo); }
          else mapa.set(v, r);
        }
      }
    }
    // chaves unicas compostas: a combinacao dos campos nao pode se repetir
    const titulo = n => (campos.find(c => c.nomeCampo === n) || {}).titulo || n;
    for (const g of (form.definicoes?.chavesUnicas || []).filter(g => Array.isArray(g) && g.length)) {
      const mapa = new Map();
      for (const r of lista) {
        const vals = g.map(n => String(r.dados[n] ?? '').trim());
        if (vals.every(v => v === '')) continue;
        const chave = JSON.stringify(vals);
        if (mapa.has(chave)) {
          g.forEach(n => { r.erros.add(n); mapa.get(chave).erros.add(n); });
          erros.push(`Registro repetido em ${g.map(titulo).join(' + ')}: ${vals.map(v => v || '(vazio)').join(' / ')}.`);
        } else mapa.set(chave, r);
      }
    }
    return erros;
  }

  async function salvar() {
    const erros = validar();
    if (erros.length) {
      // leva para a pagina do primeiro erro
      const lista = linhasFiltradas();
      const idx = lista.findIndex(({ r }) => r.erros && r.erros.size);
      if (idx >= 0) pagina = Math.floor(idx / tamanhoPagina(lista));
      renderTabela();
      const unicosMsg = [...new Set(erros)];
      return aviso('Corrija os campos destacados:\n' + unicosMsg.slice(0, 6).join('\n') + (unicosMsg.length > 6 ? '\n...' : ''), 'erro');
    }
    if (!pendencias()) return aviso('Nenhuma alteração para salvar.');

    // grava na ordem do arquivo, com os novos no final
    const linhas = registros.filter(r => r.estado !== 'excluido' && r.estado !== 'novo')
      .concat(registros.filter(r => r.estado === 'novo'))
      .map(r => r.dados);
    $('btnSalvar').disabled = true;
    try {
      const r = await api('/dados/' + encodeURIComponent(idForm), { body: { linhas, versao } });
      aviso(`Registros salvos (${r.linhas}).`, 'sucesso');
      await carregarDados();
    } catch (e) {
      aviso(e.message, 'erro');
    } finally {
      $('btnSalvar').disabled = false;
    }
  }

  async function carregarDados() {
    const r = await api('/dados/' + encodeURIComponent(idForm));
    versao = r.versao;
    registros = r.linhas.map(l => ({ id: ++seq, dados: Object.assign({}, l), original: Object.assign({}, l), estado: '' }));
    cacheOpcoes.clear();
    renderTabela();
  }

  async function recarregar() {
    if (pendencias() && !await confirmar('Há alterações não salvas. Descartar e recarregar?', 'Recarregar')) return;
    try { await carregarDados(); } catch (e) { aviso(e.message, 'erro'); }
  }

  // ------------------------------------------------------------ inicio
  async function iniciar() {
    const rotular = (id, ic, texto) => $(id).append(icone(ic), texto);
    rotular('btnNovo', 'novo', 'Novo');
    rotular('btnSalvar', 'salvar', 'Salvar');
    rotular('btnRecarregar', 'recarregar', 'Recarregar');
    $('btnNovo').addEventListener('click', novo);
    $('btnSalvar').addEventListener('click', salvar);
    $('btnRecarregar').addEventListener('click', recarregar);
    $('btnPagAnt').addEventListener('click', () => { pagina--; renderTabela(); });
    $('btnPagProx').addEventListener('click', () => { pagina++; renderTabela(); });
    let t;
    $('txtBusca').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { filtro = e.target.value.trim(); pagina = 0; renderTabela(); }, 200); });
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(); }
    });
    window.addEventListener('beforeunload', e => { if (pendencias()) { e.preventDefault(); e.returnValue = ''; } });

    if (WK.parametroUrl('voltar')) {
      const v = $('lnkVoltar');
      v.classList.remove('oculto');
      v.href = 'form.html?id=' + encodeURIComponent(idForm || '');
      v.append(icone('engrenagem'));
    }

    if (!idForm) { $('titulo').textContent = 'Informe o formulário (?id=...)'; return; }
    try {
      form = await api('/forms/' + encodeURIComponent(idForm));
      campos = (form.campos || []).map(c => Object.assign({}, c, {
        definicoes: Object.assign({ valorInicial: { fonte: 'nenhum' }, opcoes: { fonte: 'lista', valor: '' } }, c.definicoes || {}),
      }));
      visiveis = campos.filter(c => !c.definicoes.oculto);
      $('titulo').textContent = form.descricao || form.id;
      document.title = form.descricao || form.id;
      renderCabecalho();
      await carregarDados();
    } catch (e) {
      $('titulo').textContent = 'Erro';
      $('grade').tBodies[0].innerHTML = '';
      $('grade').tBodies[0].appendChild(h('tr', {}, h('td', { class: 'vazio' }, e.message)));
    }
  }

  iniciar();
})();
