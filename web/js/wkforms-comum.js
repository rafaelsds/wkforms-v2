/* Funcoes compartilhadas pelas paginas do wkforms-v2 */
(function (global) {
  'use strict';

  // As paginas e a API vem do mesmo servico. URL relativa a pagina: funciona tanto direto
  // (http://servidor:5600/form.html -> /api) quanto pelo proxy do Apache (/wkforms/form.html -> /wkforms/api).
  const API = new URL('api', location.href).href;

  // Sem sessao valida no weKnow (HTTP 401): cobre a tela com o aviso para entrar de novo.
  function semSessao(msg) {
    if (document.getElementById('sem-sessao')) return;
    const capa = document.createElement('div');
    capa.id = 'sem-sessao';
    capa.innerHTML = '<div class="sem-sessao-caixa"><strong>Sessão do weKnow expirada</strong>'
      + '<p></p><button type="button">Tentar de novo</button></div>';
    capa.querySelector('p').textContent = msg || 'Entre no weKnow e abra a tela de novo.';
    capa.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(capa);
  }

  async function api(caminho, opcoes = {}) {
    const cfg = { method: opcoes.method || 'GET', headers: {} };
    if (opcoes.body !== undefined) {
      cfg.method = opcoes.method || 'POST';
      cfg.headers['Content-Type'] = 'application/json';
      cfg.body = JSON.stringify(opcoes.body);
    }
    let resp;
    try {
      resp = await fetch(API + caminho, cfg);
    } catch (e) {
      throw new Error('Não foi possível conectar ao serviço wkforms (' + API + ').');
    }
    let dados = null;
    try { dados = await resp.json(); } catch (e) { /* sem corpo */ }
    if (!resp.ok) {
      if (resp.status === 401) semSessao(dados && dados.erro);
      const erro = new Error((dados && dados.erro) || ('Erro HTTP ' + resp.status));
      erro.status = resp.status;
      throw erro;
    }
    return dados;
  }

  // ---------------------------------------------------------------- avisos
  function aviso(msg, tipo = '', ms = 3500) {
    let box = document.getElementById('avisos');
    if (!box) {
      box = document.createElement('div');
      box.id = 'avisos';
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'aviso-toast ' + tipo;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), tipo === 'erro' ? Math.max(ms, 7000) : ms);
  }

  function confirmar(msg, textoOk = 'Confirmar') {
    return new Promise(resolve => {
      const fundo = h('div', { class: 'modal-fundo' });
      const fechar = v => { fundo.remove(); resolve(v); };
      const modal = h('div', { class: 'modal', style: 'width:min(420px,100%)' },
        h('div', { class: 'corpo', style: 'white-space:pre-line' }, msg),
        h('footer', {},
          h('button', { class: 'btn', onclick: () => fechar(false) }, 'Cancelar'),
          h('button', { class: 'btn primario', onclick: () => fechar(true) }, textoOk)));
      fundo.appendChild(modal);
      fundo.addEventListener('mousedown', e => { if (e.target === fundo) fechar(false); });
      document.body.appendChild(fundo);
      modal.querySelector('.primario').focus();
    });
  }

  // ---------------------------------------------------------------- DOM
  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && k !== 'list' && k !== 'style') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) {
      if (f === null || f === undefined || f === false) continue;
      el.appendChild(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return el;
  }

  const ICONES = {
    novo: '<path d="M12 5v14M5 12h14"/>',
    salvar: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    lixo: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    desfazer: '<path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 8"/>',
    recarregar: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    engrenagem: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    cima: '<path d="M18 15l-6-6-6 6"/>',
    baixo: '<path d="M6 9l6 6 6-6"/>',
    tabela: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    codigo: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
    copiar: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    fechar: '<path d="M18 6L6 18M6 6l12 12"/>',
    play: '<path d="M6 4l14 8-14 8z"/>',
  };
  function icone(nome) {
    const span = document.createElement('span');
    span.style.display = 'contents';
    span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONES[nome] || '') + '</svg>';
    return span.firstChild;
  }

  /** Parametro da URL; aceita o nome em maiusculas ou minusculas (?cd_banco= ou ?CD_BANCO=). */
  function parametroUrl(nome) {
    const ps = new URLSearchParams(location.search);
    if (ps.has(nome)) return ps.get(nome);
    const alvo = String(nome).toUpperCase();
    for (const [k, v] of ps) if (k.toUpperCase() === alvo) return v;
    return null;
  }

  /**
   * Valor do parametro $NOME de um SQL: o campo da linha com esse nome (sem diferenciar
   * maiusculas/minusculas: $cd_banco = CD_BANCO) ou, se nao houver, o parametro da URL.
   */
  function valorParametro(linha, nome) {
    if (linha) {
      if (linha[nome] != null) return linha[nome];
      const alvo = String(nome).toUpperCase();
      const k = Object.keys(linha).find(k => k.toUpperCase() === alvo);
      if (k !== undefined && linha[k] != null) return linha[k];
    }
    return parametroUrl(nome) ?? '';
  }

  // ---------------------------------------------------------------- tipos
  const TIPOS_INPUT = [
    ['text', 'Texto'],
    ['textarea', 'Texto longo'],
    ['number', 'Número'],
    ['date', 'Data'],
    ['month', 'Mês/ano'],
    ['datetime-local', 'Data e hora'],
    ['time', 'Hora'],
    ['select', 'Lista (select)'],
    ['checkbox', 'Caixa de seleção'],
  ];
  const TIPOS_DADO = [
    ['texto', 'Texto'],
    ['inteiro', 'Inteiro'],
    ['decimal', 'Decimal'],
    ['data', 'Data'],
    ['datahora', 'Data e hora'],
    ['hora', 'Hora'],
    ['booleano', 'Booleano'],
  ];
  const DADO_PADRAO_POR_INPUT = {
    text: 'texto', textarea: 'texto', number: 'decimal', date: 'data', month: 'data',
    'datetime-local': 'datahora', time: 'hora', checkbox: 'booleano', select: 'texto',
  };

  // ---------------------------------------------------------------- helpers p/ JS do usuario
  const pad = n => String(n).padStart(2, '0');
  const fmtData = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const AJUDANTES = {
    hoje: () => fmtData(new Date()),
    agora: () => { const d = new Date(); return fmtData(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); },
    hora: () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); },
    inicioMes: (desloc = 0) => { const d = new Date(); return fmtData(new Date(d.getFullYear(), d.getMonth() + desloc, 1)); },
    fimMes: (desloc = 0) => { const d = new Date(); return fmtData(new Date(d.getFullYear(), d.getMonth() + desloc + 1, 0)); },
    somarDias: (dias, base) => { const d = base ? new Date(base + 'T00:00:00') : new Date(); d.setDate(d.getDate() + dias); return fmtData(d); },
    param: nome => parametroUrl(nome),
  };

  /** Executa o codigo JS definido pelo usuario no cadastro. */
  function executarJs(codigo, contexto = {}) {
    const nomes = Object.keys(AJUDANTES).concat(Object.keys(contexto));
    const valores = Object.values(AJUDANTES).concat(Object.values(contexto));
    const corpo = /\breturn\b/.test(codigo) ? codigo : 'return (' + codigo + ');';
    // eslint-disable-next-line no-new-func
    return new Function(...nomes, corpo)(...valores);
  }

  /** Converte o texto da fonte "lista" em [{valor, label}]. Aceita "1=Setor A", "1;Setor A" ou "Setor A". */
  function parseLista(texto) {
    return String(texto || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^([^=;|]*)[=;|](.*)$/);
      return m ? { valor: m[1].trim(), label: m[2].trim() } : { valor: l, label: l };
    });
  }

  /** Normaliza o retorno de JS/SQL para [{valor, label}]. */
  function normalizarOpcoes(lista) {
    if (!Array.isArray(lista)) return [];
    return lista.map(o => {
      if (Array.isArray(o)) return { valor: String(o[0] ?? ''), label: String(o.length > 1 ? o[1] : o[0]) };
      if (o && typeof o === 'object') {
        const valor = o.valor ?? o.value ?? o.id ?? o.codigo ?? Object.values(o)[0];
        const label = o.label ?? o.descricao ?? o.texto ?? o.text ?? Object.values(o)[1] ?? valor;
        return { valor: String(valor ?? ''), label: String(label ?? '') };
      }
      return { valor: String(o), label: String(o) };
    });
  }

  /** Parametros ($NOME) usados num SQL - permite selects dependentes de outros campos da linha. */
  function parametrosSql(sql) {
    return [...new Set((String(sql || '').match(/\$[A-Za-z_][A-Za-z0-9_]*/g) || []).map(p => p.slice(1)))];
  }

  /**
   * Transforma um <select> em campo pesquisavel (digitar filtra as opcoes).
   * O <select> continua existindo (oculto) e segue sendo a fonte do valor:
   * sel.value, o evento 'change' e a troca das <option> continuam funcionando.
   */
  /**
   * opts.permitirVazio: apagar o texto e sair do campo limpa o valor (usa a opcao vazia).
   * Funciona tambem com o select ainda fora da pagina: insira o "caixa" retornado.
   */
  function comboPesquisa(sel, opts = {}) {
    const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const caixa = h('div', { class: 'combo' });
    const txt = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', title: sel.title || '' });
    const lista = h('div', { class: 'combo-lista' });
    if (sel.style.minWidth) caixa.style.minWidth = sel.style.minWidth;
    if (sel.parentNode) sel.parentNode.insertBefore(caixa, sel);
    caixa.append(txt, lista, sel);
    sel.style.display = 'none';
    txt.disabled = sel.disabled;

    let itens = [], ativo = -1, aberto = false;

    const opcoes = () => [...sel.options];
    const opcaoVazia = () => opcoes().find(o => o.value === '');
    function sincronizar() {
      const o = sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
      txt.value = o && o.value !== '' ? o.text : '';
      txt.placeholder = (opcaoVazia() || {}).text || 'pesquisar...';
    }
    function marcar(i) {
      ativo = i;
      itens.forEach((it, j) => it.el.classList.toggle('ativo', j === i));
      if (itens[i]) itens[i].el.scrollIntoView({ block: 'nearest' });
    }
    function montar(filtro) {
      const termos = normalizar(filtro).split(/\s+/).filter(Boolean);
      lista.innerHTML = '';
      itens = opcoes().filter(o => o.value !== '' && termos.every(t => normalizar(o.text).includes(t)))
        .map(o => {
          const el = h('div', { class: 'combo-item' + (o.value === sel.value ? ' selecionado' : '') }, o.text);
          el.addEventListener('mousedown', e => { e.preventDefault(); escolher(o.value); });
          return { el, valor: o.value };
        });
      if (!itens.length) lista.appendChild(h('div', { class: 'combo-vazio' }, 'Nenhum resultado'));
      itens.forEach(it => lista.appendChild(it.el));
      const atual = itens.findIndex(it => it.valor === sel.value);
      marcar(atual >= 0 ? atual : (itens.length ? 0 : -1));
    }
    // a lista flutua (position: fixed) para nao ser cortada por tabelas com rolagem; abre para cima perto do rodape
    function posicionar() {
      const r = txt.getBoundingClientRect();
      const abaixo = window.innerHeight - r.bottom, acima = r.top;
      lista.style.left = r.left + 'px';
      lista.style.minWidth = r.width + 'px';
      if (abaixo < 220 && acima > abaixo) {
        lista.style.top = 'auto'; lista.style.bottom = (window.innerHeight - r.top + 2) + 'px';
        lista.style.maxHeight = Math.min(320, acima - 8) + 'px';
      } else {
        lista.style.bottom = 'auto'; lista.style.top = (r.bottom + 2) + 'px';
        lista.style.maxHeight = Math.min(320, abaixo - 8) + 'px';
      }
    }
    function abrir(filtro) { aberto = true; caixa.classList.add('aberto'); posicionar(); montar(filtro); }
    function fechar() { aberto = false; caixa.classList.remove('aberto'); }
    function escolher(valor) {
      fechar();
      if (valor !== sel.value) {
        sel.value = valor;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      sincronizar();
      txt.blur();
    }

    txt.addEventListener('focus', () => { txt.select(); abrir(''); });
    txt.addEventListener('click', () => { if (!aberto) abrir(''); });
    txt.addEventListener('input', () => abrir(txt.value));
    txt.addEventListener('blur', () => {
      if (opts.permitirVazio && aberto && !txt.value.trim() && sel.value !== '' && opcaoVazia()) return escolher('');
      fechar(); sincronizar();
    });
    txt.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!aberto) return abrir('');
        if (itens.length) marcar((ativo + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (opts.permitirVazio && !txt.value.trim() && opcaoVazia()) escolher('');
        else if (aberto && itens[ativo]) escolher(itens[ativo].valor);
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        fechar(); sincronizar(); txt.blur();
      }
    });

    // atribuir sel.value pelo codigo atualiza o texto exibido
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', {
      configurable: true,
      get() { return proto.get.call(this); },
      set(v) { proto.set.call(this, v); sincronizar(); },
    });
    // troca das <option> (ex.: lista recarregada) tambem atualiza
    new MutationObserver(() => { sincronizar(); if (aberto) montar(txt.value); })
      .observe(sel, { childList: true });

    sincronizar();
    return { atualizar: sincronizar, input: txt, caixa };
  }

  // rolar a pagina/tabela ou redimensionar fecha a lista aberta (ela flutua sobre a tela)
  const fecharComboAberto = e => {
    const aberto = document.querySelector('.combo.aberto');
    if (aberto && !(e.target instanceof Node && aberto.contains(e.target))) aberto.querySelector('input').blur();
  };
  document.addEventListener('scroll', fecharComboAberto, true);
  window.addEventListener('resize', fecharComboAberto);

  // Versao do projeto (vem do servidor) nos elementos .versao-app do cabecalho
  document.addEventListener('DOMContentLoaded', () => {
    const alvos = document.querySelectorAll('.versao-app');
    if (!alvos.length) return;
    api('/status').then(s => alvos.forEach(el => {
      el.textContent = 'v' + s.versao;
      el.title = 'wkforms versão ' + s.versao;
    })).catch(() => {});
  });

  // Esc fecha o modal aberto mais recente
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const modais = document.querySelectorAll('.modal-fundo');
    if (modais.length) modais[modais.length - 1].remove();
  });

  global.WK = {
    API, api, aviso, confirmar, h, icone, parametroUrl,
    TIPOS_INPUT, TIPOS_DADO, DADO_PADRAO_POR_INPUT,
    AJUDANTES, executarJs, parseLista, normalizarOpcoes, parametrosSql, valorParametro, comboPesquisa,
  };
})(window);
