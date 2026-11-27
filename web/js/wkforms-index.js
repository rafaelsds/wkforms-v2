(async function () {
  'use strict';
  const { api, h } = WK;
  const tbody = document.getElementById('lista');
  try {
    const lista = await api('/forms');
    tbody.innerHTML = '';
    if (!lista.length) tbody.appendChild(h('tr', {}, h('td', { colspan: 5, class: 'vazio' }, 'Nenhum formulário cadastrado.')));
    lista.forEach(f => tbody.appendChild(h('tr', {},
      h('td', {}, h('code', {}, f.id)),
      h('td', {}, f.descricao),
      h('td', {}, f.campos),
      h('td', {}, (f.atualizadoEm || '').replace('T', ' ')),
      h('td', { class: 'acoes' },
        h('a', { class: 'btn', href: 'form.html?id=' + encodeURIComponent(f.id) }, 'Editar'), ' ',
        h('a', { class: 'btn primario', href: 'registro.html?id=' + encodeURIComponent(f.id) + '&voltar=1' }, 'Registros')))));
  } catch (e) {
    tbody.innerHTML = '';
    tbody.appendChild(h('tr', {}, h('td', { colspan: 5, class: 'vazio' }, e.message)));
  }
})();
