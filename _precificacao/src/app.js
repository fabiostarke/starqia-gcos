/*
 * STARQIA.GCOS – Precificação: interface
 * Tudo é editável: parâmetros, blocos, linhas, fórmulas, nomes, formatos e textos.
 * Roda dentro da Área do cliente (iframe isolado; os dados passam pela página da área)
 * ou sozinha (dados no localStorage do navegador).
 */
(function () {
  'use strict';
  const E = window.PrecEngine;
  const M = window.PrecModelos;
  const CHAVE_LOCAL = 'gcos-precificacao-v1';

  // ───────────────────────── utilidades ─────────────────────────
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const agora = () => new Date().toISOString();
  const dataBR = iso => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return d && m && a ? `${d}/${m}/${a}` : iso; };
  const horaBR = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const ehNumeroSimples = s => /^\s*-?[\d.,]+\s*%?\s*$/.test(String(s == null ? '' : s)) || String(s == null ? '' : s).trim() === '';
  const RE_NOME = /^[A-Za-z_À-ÿ][\wÀ-ÿ]*$/;

  function h(tag, at, ...filhos) {
    const el = document.createElement(tag);
    if (at) for (const k of Object.keys(at)) {
      const v = at[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (/^data[A-Z]/.test(k)) el.setAttribute('data-' + k.slice(4).replace(/^[A-Z]/, c => c.toLowerCase()).replace(/[A-Z]/g, m => '-' + m.toLowerCase()), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) el.appendChild(typeof f === 'string' ? document.createTextNode(f) : f);
    return el;
  }

  function toast(msg, ms) {
    const t = h('div', { class: 'toast', role: 'status', text: msg });
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms || 2600);
  }

  // ───────────────────────── armazenamento ─────────────────────────
  const Armazem = (function () {
    let modo = 'memoria', usuario = '', seq = 0;
    const pend = new Map();
    const naArea = window.parent && window.parent !== window;
    window.addEventListener('message', ev => {
      if (!naArea || ev.source !== window.parent) return;
      const m = ev.data;
      if (!m || m.canal !== 'gcos-area') return;
      if (m.tipo === 'status') { S.statusNuvem = m.texto || ''; mostrarStatus(); return; }
      if (m.tipo !== 'resposta') return;
      const p = pend.get(m.id);
      if (!p) return;
      pend.delete(m.id);
      if (m.ok) p.res(m.dados); else p.rej(new Error(m.erro || 'Falha ao gravar'));
    });
    function pai(tipo, dados, espera) {
      return new Promise((res, rej) => {
        const id = ++seq;
        pend.set(id, { res, rej });
        window.parent.postMessage({ canal: 'gcos-area', tipo, id, app: 'precificacao', dados }, '*');
        setTimeout(() => { if (pend.has(id)) { pend.delete(id); rej(new Error('Sem resposta da área')); } }, espera || 25000);
      });
    }
    return {
      async iniciar() {
        if (naArea) {
          try { const r = await pai('ola', null, 2000); modo = 'area'; usuario = (r && r.usuario) || ''; return; } catch (e) { /* segue */ }
        }
        try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); modo = 'local'; } catch (e) { modo = 'memoria'; }
      },
      async carregar() {
        if (modo === 'area') return pai('ler', null, 30000);
        if (modo === 'local') { const s = localStorage.getItem(CHAVE_LOCAL); return s ? JSON.parse(s) : null; }
        return null;
      },
      async gravar(d) {
        if (modo === 'area') return pai('gravar', d);
        if (modo === 'local') localStorage.setItem(CHAVE_LOCAL, JSON.stringify(d));
      },
      get modo() { return modo; },
      get usuario() { return usuario; },
    };
  })();

  // ───────────────────────── estado ─────────────────────────
  const S = {
    lista: [], excluidos: {}, atualId: null, aba: 'planilha', calc: null,
    hist: [], detLinha: new Set(), detParam: new Set(), cfgBloco: new Set(),
    status: '', statusErro: false, statusNuvem: '', timerSalvar: null,
    resumoAberto: true,
  };
  const orc = () => S.lista.find(o => o.id === S.atualId) || null;
  const todasLinhas = o => (o.blocos || []).flatMap(b => b.linhas.map(l => ({ l, b })));
  const acharLinha = id => { for (const b of orc().blocos) { const i = b.linhas.findIndex(l => l.id === id); if (i >= 0) return { b, l: b.linhas[i], i }; } return null; };
  const acharBloco = id => { const o = orc(); const i = o.blocos.findIndex(b => b.id === id); return i >= 0 ? { b: o.blocos[i], i } : null; };
  const acharParam = id => { const o = orc(); const i = o.parametros.findIndex(p => p.id === id); return i >= 0 ? { p: o.parametros[i], i } : null; };

  function snapshot() {
    const o = orc(); if (!o) return;
    const j = JSON.stringify(o);
    const ult = S.hist[S.hist.length - 1];
    if (ult && ult.id === o.id && ult.j === j) return;
    S.hist.push({ id: o.id, j });
    if (S.hist.length > 80) S.hist.shift();
  }
  function desfazer() {
    const o = orc(); if (!o) return;
    const atual = JSON.stringify(o);
    while (S.hist.length) {
      const s = S.hist.pop();
      if (s.id !== o.id || s.j === atual) continue;
      const i = S.lista.findIndex(x => x.id === o.id);
      S.lista[i] = JSON.parse(s.j);
      tocar(); render(); toast('Alteração desfeita');
      return;
    }
    toast('Nada para desfazer');
  }

  function tocar() {
    const o = orc(); if (o) o.atualizadoEm = agora();
    S.status = 'Alterações não salvas…'; S.statusErro = false; mostrarStatus();
    clearTimeout(S.timerSalvar);
    S.timerSalvar = setTimeout(salvar, 700);
  }
  async function salvar() {
    clearTimeout(S.timerSalvar);
    try {
      await Armazem.gravar({ versao: 1, app: 'gcos-precificacao', orcamentos: S.lista, excluidos: S.excluidos, atual: S.atualId });
      S.status = Armazem.modo === 'memoria' ? 'Sem armazenamento: exporte para não perder' : 'Salvo às ' + horaBR();
      S.statusErro = Armazem.modo === 'memoria';
    } catch (e) {
      S.status = 'Erro ao salvar: ' + e.message; S.statusErro = true;
    }
    mostrarStatus();
  }
  function mostrarStatus() {
    const el = $('#status'); if (!el) return;
    el.textContent = [S.status, S.statusNuvem].filter(Boolean).join(' · ');
    el.classList.toggle('erro', !!S.statusErro);
  }

  // ───────────────────────── nomes e referências ─────────────────────────
  function catalogoNomes(o) {
    const out = [];
    o.parametros.forEach(p => out.push({ n: p.nome, d: p.desc, tipo: 'Parâmetro' }));
    o.blocos.forEach(b => {
      out.push({ n: b.ref, d: 'Total: ' + b.titulo, tipo: 'Bloco' });
      b.linhas.forEach(l => out.push({ n: l.nome, d: l.desc, tipo: 'Linha · ' + b.ref }));
    });
    return out;
  }
  function formulasDe(o) {
    const f = [];
    o.parametros.forEach(p => f.push(p.formula));
    o.blocos.forEach(b => { f.push(b.total); b.linhas.forEach(l => f.push(l.qtd, l.valor, l.formula)); });
    return f;
  }
  function usosDe(o, nome) {
    const k = String(nome).toLowerCase();
    return formulasDe(o).filter(src => E.referencias(src).some(r => r.toLowerCase().split('.')[0] === k)).length;
  }
  function validarNomeNovo(o, novo, antigo) {
    if (!RE_NOME.test(novo)) return 'Use letras, números e _ (sem espaços; não comece com número).';
    if (E.RESERVADOS.has(novo.toLowerCase())) return '"' + novo + '" é uma palavra reservada.';
    if (novo.toLowerCase() !== String(antigo).toLowerCase() && E.indexar(o).nomes.has(novo.toLowerCase())) return 'Já existe um item com o nome "' + novo + '".';
    return null;
  }
  function renomearItem(obj, campo, novo, input) {
    const o = orc();
    novo = String(novo || '').trim();
    const antigo = obj[campo];
    if (novo === antigo) return;
    const erro = validarNomeNovo(o, novo, antigo);
    if (erro) { toast(erro, 4000); if (input) input.value = antigo; return; }
    snapshot();
    const n = E.renomear(o, antigo, novo);
    obj[campo] = novo;
    tocar(); render();
    toast(n ? `Nome trocado em ${n} fórmula(s).` : 'Nome alterado.');
  }

  // ───────────────────────── cálculo e saídas ─────────────────────────
  function rotuloDe(o, nome) {
    const k = String(nome).toLowerCase();
    const p = o.parametros.find(x => x.nome.toLowerCase() === k); if (p) return { t: p.desc || p.nome, f: p.formato };
    for (const b of o.blocos) {
      if (b.ref.toLowerCase() === k) return { t: b.titulo, f: 'moeda' };
      const l = b.linhas.find(x => x.nome.toLowerCase() === k); if (l) return { t: l.desc || l.nome, f: l.fmt };
    }
    return { t: nome, f: 'moeda' };
  }
  function listaErros(o, c) {
    const out = [];
    o.parametros.forEach(p => { const e = c.erroRaiz('p:' + p.id); if (e) out.push(`Parâmetro ${p.nome}: ${e}`); });
    o.blocos.forEach(b => {
      if (c.erroRaiz('b:' + b.id)) out.push(`Total do bloco ${b.ref}: ${c.erroRaiz('b:' + b.id)}`);
      b.linhas.forEach(l => ['qtd', 'valor', 'r'].forEach(cp => {
        const e = c.erroRaiz(`l:${l.id}:${cp}`);
        if (e) out.push(`${b.ref} › ${l.desc || l.nome} (${cp === 'r' ? 'resultado' : cp}): ${e}`);
      }));
    });
    return out;
  }

  function atualizarSaidas() {
    const o = orc(); if (!o) return;
    const c = S.calc = E.calcular(o);
    $$('[data-out]').forEach(el => {
      const k = el.getAttribute('data-out');
      const v = c.v(k), err = c.erro(k);
      if (el.classList.contains('prev')) {
        const inp = el.previousElementSibling;
        if (inp && ehNumeroSimples(inp.value) && !err) { el.textContent = ''; el.classList.remove('erro-v'); el.removeAttribute('title'); return; }
      }
      el.textContent = err ? '#ERRO' : E.fmt(v, el.getAttribute('data-fmt') || 'moeda');
      el.classList.toggle('erro-v', !!err);
      if (err) el.title = err; else el.removeAttribute('title');
    });
    const lado = $('#lado'); if (lado && !lado.contains(document.activeElement)) lado.replaceChildren(...renderLado(o, c));
    const av = $('#avisos'); if (av) av.replaceChildren(...renderAvisos(o, c));
    const ta = $('#tab-anos'); if (ta) ta.replaceChildren(renderTabelaAnos(o));
  }

  // ───────────────────────── render geral ─────────────────────────
  function render() {
    const app = $('#app');
    fecharAC();
    const o = orc();
    if (!o || S.aba === 'novo') {
      app.replaceChildren(renderTopo(o), renderNovo(!o));
      mostrarStatus();
      return;
    }
    const principal = h('main', { class: 'principal', id: 'principal' });
    if (S.aba === 'planilha') principal.append(h('div', { id: 'avisos' }), ...o.blocos.map(renderBloco), h('div', { class: 'rodape' },
      h('button', { class: 'btn', type: 'button', dataAcao: 'add-bloco', text: '+ Adicionar bloco' }),
      h('span', { class: 'dica', text: 'Dica: clique no nome cinza abaixo da descrição para ver/trocar como a linha é chamada nas fórmulas.' })));
    if (S.aba === 'parametros') principal.append(h('div', { id: 'avisos' }), ...renderParametros(o));
    if (S.aba === 'proposta') principal.append(renderProposta(o));
    if (S.aba === 'reforma') principal.append(renderReforma(o));
    if (S.aba === 'ajuda') principal.append(renderAjuda(o));
    app.replaceChildren(renderTopo(o), renderAbas(), h('div', { class: 'grade' }, principal, h('aside', { class: 'lado', id: 'lado', 'aria-label': 'Resumo' })));
    atualizarSaidas();
    mostrarStatus();
  }

  function renderTopo(o) {
    const sel = h('select', { class: 'sel-orc', id: 'sel-orc', 'aria-label': 'Orçamento aberto' });
    if (!S.lista.length) sel.append(h('option', { text: 'Nenhum orçamento' }));
    [...S.lista].sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm))).forEach(x => {
      sel.append(h('option', { value: x.id, selected: x.id === S.atualId, text: (x.nome || 'Sem nome') + (x.meta && x.meta.cliente ? ' — ' + x.meta.cliente : '') }));
    });
    const tem = !!o;
    return h('header', { class: 'topo' }, h('div', { class: 'topo-in' },
      h('div', { class: 'marca', html: 'STARQIA<b>.GCOS</b><small>Precificação</small>' }),
      sel,
      h('div', { class: 'acoes' },
        h('button', { class: 'btn pri', type: 'button', dataAcao: 'novo', text: '+ Novo' }),
        h('button', { class: 'btn esc', type: 'button', dataAcao: 'duplicar', disabled: !tem, text: 'Duplicar' }),
        h('button', { class: 'btn esc', type: 'button', dataAcao: 'desfazer', disabled: !tem, title: 'Desfazer (Ctrl+Z fora dos campos)', text: '↶ Desfazer' }),
        h('button', { class: 'btn esc', type: 'button', dataAcao: 'exportar', disabled: !tem, title: 'Baixar este orçamento em arquivo .json', text: 'Exportar' }),
        h('button', { class: 'btn esc', type: 'button', dataAcao: 'importar', title: 'Abrir orçamento de um arquivo .json', text: 'Importar' }),
        h('button', { class: 'btn esc', type: 'button', dataAcao: 'imprimir', dataModo: 'completo', disabled: !tem, text: 'Imprimir / PDF' }),
        h('button', { class: 'btn esc', type: 'button', dataAcao: 'excluir-orc', disabled: !tem, text: 'Excluir' })),
      h('span', { class: 'status', id: 'status', role: 'status' })));
  }

  function renderAbas() {
    const abas = [['planilha', 'Planilha de custos'], ['parametros', 'Parâmetros'], ['reforma', 'Reforma ano a ano'], ['proposta', 'Proposta e impressão'], ['ajuda', 'Fórmulas e nomes']];
    return h('nav', { class: 'abas', role: 'tablist', 'aria-label': 'Seções' }, abas.map(([id, t]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(S.aba === id), dataAcao: 'aba', dataAba: id, text: t })));
  }

  function renderNovo(vazio) {
    return h('div', { class: 'vazio' },
      h('h1', { text: vazio ? 'Comece um orçamento' : 'Novo orçamento' }),
      h('p', { text: 'Escolha um modelo. Depois tudo pode ser alterado: valores, percentuais, fórmulas, linhas, blocos e nomes.' }),
      h('div', { class: 'modelos' }, M.MODELOS.map(m => h('button', { class: 'modelo', type: 'button', dataAcao: 'criar', dataModelo: m.id },
        h('strong', { text: m.titulo }), h('span', { text: m.descricao })))),
      !vazio ? h('p', { style: 'margin-top:18px' }, h('button', { class: 'btn', type: 'button', dataAcao: 'aba', dataAba: 'planilha', text: '← Voltar ao orçamento aberto' })) : null);
  }

  function renderAvisos(o, c) {
    const out = [];
    const erros = listaErros(o, c);
    const prob = c.problemas || [];
    if (prob.length || erros.length) {
      const itens = prob.concat(erros);
      out.push(h('div', { class: 'aviso erro', role: 'alert' },
        h('strong', { text: `${itens.length} problema(s) nas fórmulas` }),
        h('ul', null, itens.slice(0, 10).map(t => h('li', { text: t }))),
        itens.length > 10 ? h('div', { text: `… e mais ${itens.length - 10}.` }) : null));
    }
    return out;
  }

  // ───────────────────────── blocos e linhas ─────────────────────────
  function renderBloco(b, idx) {
    const o = orc();
    const mostraQtd = b.colQtd !== '' && b.colQtd != null;
    const mostraVal = b.colValor !== '' && b.colValor != null;
    const cab = h('div', { class: 'cab' },
      h('button', { class: 'ico', type: 'button', dataAcao: 'toggle-bloco', dataId: b.id, 'aria-expanded': String(b.aberto !== false), title: b.aberto === false ? 'Abrir' : 'Recolher', text: b.aberto === false ? '▸' : '▾' }),
      h('h3', null, h('input', { class: 'titulo-ed', value: b.titulo, dataAlvo: `b:${b.id}:titulo`, 'aria-label': 'Título do bloco' })),
      h('button', { class: 'ref', type: 'button', dataAcao: 'cfg-bloco', dataId: b.id, title: 'Nome do total nas fórmulas (clique para configurar o bloco)', text: b.ref }),
      b.semTotal ? null : h('span', { class: 'total-bloco', dataOut: 'b:' + b.id, dataFmt: 'moeda' }),
      h('button', { class: 'ico', type: 'button', dataAcao: 'cfg-bloco', dataId: b.id, title: 'Configurar bloco', 'aria-label': 'Configurar bloco', text: '⚙' }),
      h('button', { class: 'ico', type: 'button', dataAcao: 'mover-bloco', dataId: b.id, dataDir: '-1', disabled: idx === 0, title: 'Subir bloco', 'aria-label': 'Subir bloco', text: '↑' }),
      h('button', { class: 'ico', type: 'button', dataAcao: 'mover-bloco', dataId: b.id, dataDir: '1', disabled: idx === o.blocos.length - 1, title: 'Descer bloco', 'aria-label': 'Descer bloco', text: '↓' }),
      h('button', { class: 'ico perigo', type: 'button', dataAcao: 'excluir-bloco', dataId: b.id, title: 'Excluir bloco', 'aria-label': 'Excluir bloco', text: '✕' }));
    const card = h('section', { class: 'cartao' + (b.aberto === false ? ' fechado' : ''), 'aria-label': b.titulo }, cab);
    if (S.cfgBloco.has(b.id)) card.append(renderCfgBloco(b));
    if (b.descricao) card.append(h('div', { class: 'desc-bloco', text: b.descricao }));

    const thead = h('tr', null,
      h('th', { class: 'c-cod', text: 'Cód.' }), h('th', { text: 'Descrição' }),
      mostraQtd ? h('th', { class: 'c-qtd num', text: b.colQtd }) : null,
      mostraVal ? h('th', { class: 'c-val num', text: b.colValor }) : null,
      h('th', { class: 'c-fx', text: 'Fórmula do resultado' }), h('th', { class: 'c-res num', text: 'Resultado' }),
      h('th', { class: 'c-sig', title: 'Soma no total do bloco', text: 'Σ' }), h('th', { class: 'c-ac', html: '<span class="sr">Ações</span>' }));
    const tbody = h('tbody');
    b.linhas.forEach((l, i) => {
      tbody.append(renderLinha(b, l, i, mostraQtd, mostraVal));
      if (S.detLinha.has(l.id)) tbody.append(renderDetLinha(l, 4 + (mostraQtd ? 1 : 0) + (mostraVal ? 1 : 0) + 2));
    });
    card.append(h('div', { class: 'tab-wrap' }, h('table', { class: 't' }, h('thead', null, thead), tbody)));
    card.append(h('div', { class: 'rodape' },
      h('button', { class: 'btn sm', type: 'button', dataAcao: 'add-linha', dataBloco: b.id, text: '+ Linha' }),
      b.total ? h('span', { class: 'dica', html: 'Total do bloco por fórmula: <code class="cod">' + esc(b.total) + '</code>' }) : null));
    return card;
  }

  function renderCfgBloco(b) {
    return h('div', { class: 'corpo', style: 'border-bottom:1px solid var(--mist-200);background:#f8faf9' }, h('div', { class: 'form-grade' },
      h('div', null, h('label', { for: 'ref-' + b.id, text: 'Nome do total (usado nas fórmulas)' }), h('input', { id: 'ref-' + b.id, class: 'fx', value: b.ref, dataRenome: `b:${b.id}:ref` })),
      h('div', null, h('label', { for: 'cq-' + b.id, text: 'Título da coluna de quantidade (vazio = oculta)' }), h('input', { id: 'cq-' + b.id, value: b.colQtd, dataAlvo: `b:${b.id}:colQtd`, dataRerender: '1' })),
      h('div', null, h('label', { for: 'cv-' + b.id, text: 'Título da coluna de valor (vazio = oculta)' }), h('input', { id: 'cv-' + b.id, value: b.colValor, dataAlvo: `b:${b.id}:colValor`, dataRerender: '1' })),
      h('div', null, h('label', { for: 'tf-' + b.id, text: 'Fórmula do total (vazio = soma das linhas Σ)' }), h('input', { id: 'tf-' + b.id, class: 'fx', value: b.total || '', dataAlvo: `b:${b.id}:total` })),
      h('div', { class: 'largo' }, h('label', { for: 'bd-' + b.id, text: 'Descrição do bloco' }), h('textarea', { id: 'bd-' + b.id, rows: 2, value: b.descricao || '', dataAlvo: `b:${b.id}:descricao` })),
      h('div', null, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: b.resumo, dataAlvo: `b:${b.id}:resumo` }), 'Mostrar o total no resumo lateral')),
      h('div', null, h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: b.semTotal, dataAlvo: `b:${b.id}:semTotal`, dataRerender: '1' }), 'Bloco sem total (só indicadores)')),
      h('div', null, h('span', { class: 'dica', text: 'Nas fórmulas: ' + b.ref + ' = total; ' + b.ref + '.qtd e ' + b.ref + '.valor = somas das colunas.' }))));
  }

  function renderLinha(b, l, i, mostraQtd, mostraVal) {
    const nota = l.nota ? h('span', { class: 'nota-i', title: l.nota, 'aria-label': 'Nota: ' + l.nota, text: 'ⓘ' }) : null;
    return h('tr', { dataLinha: l.id },
      h('td', { class: 'c-cod' }, h('input', { class: 'c', value: l.cod, dataAlvo: `l:${l.id}:cod`, 'aria-label': 'Código' })),
      h('td', null,
        h('input', { class: 'c', value: l.desc, dataAlvo: `l:${l.id}:desc`, 'aria-label': 'Descrição' }),
        h('button', { class: 'nome-l', type: 'button', dataAcao: 'det-linha', dataId: l.id, title: 'Nome usado nas fórmulas (clique para editar)', text: l.nome }), nota),
      mostraQtd ? h('td', { class: 'c-qtd' }, h('input', { class: 'c fx num', value: l.qtd, dataAlvo: `l:${l.id}:qtd`, 'aria-label': 'Quantidade' }), h('span', { class: 'prev', dataOut: `l:${l.id}:qtd`, dataFmt: 'num' })) : null,
      mostraVal ? h('td', { class: 'c-val' }, h('input', { class: 'c fx num', value: l.valor, dataAlvo: `l:${l.id}:valor`, 'aria-label': 'Valor' }), h('span', { class: 'prev', dataOut: `l:${l.id}:valor`, dataFmt: l.fmtValor })) : null,
      h('td', null, h('input', { class: 'c fx', value: l.formula, dataAlvo: `l:${l.id}:formula`, 'aria-label': 'Fórmula do resultado', placeholder: 'ex.: qtd*valor' })),
      h('td', { class: 'c-res' }, h('div', { class: 'res' + (l.soma === false ? ' fora' : ''), dataOut: `l:${l.id}:r`, dataFmt: l.fmt })),
      h('td', { class: 'c-sig' }, h('input', { type: 'checkbox', checked: l.soma !== false, dataAlvo: `l:${l.id}:soma`, dataRerender: '1', title: 'Soma no total do bloco', 'aria-label': 'Soma no total do bloco' })),
      h('td', { class: 'c-ac' },
        h('button', { class: 'ico', type: 'button', dataAcao: 'det-linha', dataId: l.id, title: 'Mais opções', 'aria-label': 'Mais opções', text: '⋯' }),
        h('button', { class: 'ico', type: 'button', dataAcao: 'mover-linha', dataId: l.id, dataDir: '-1', disabled: i === 0, title: 'Subir', 'aria-label': 'Subir linha', text: '↑' }),
        h('button', { class: 'ico', type: 'button', dataAcao: 'mover-linha', dataId: l.id, dataDir: '1', disabled: i === b.linhas.length - 1, title: 'Descer', 'aria-label': 'Descer linha', text: '↓' }),
        h('button', { class: 'ico', type: 'button', dataAcao: 'dup-linha', dataId: l.id, title: 'Duplicar', 'aria-label': 'Duplicar linha', text: '⧉' }),
        h('button', { class: 'ico perigo', type: 'button', dataAcao: 'excluir-linha', dataId: l.id, title: 'Excluir', 'aria-label': 'Excluir linha', text: '✕' })));
  }

  const FORMATOS = [['moeda', 'R$'], ['pct', '%'], ['num', 'Número']];
  const selFmt = (alvo, atual, label) => h('select', { dataAlvo: alvo, dataRerender: '1', 'aria-label': label },
    FORMATOS.map(([v, t]) => h('option', { value: v, selected: v === atual, text: t })));

  function renderDetLinha(l, colspan) {
    return h('tr', { class: 'det' }, h('td', { colspan: String(colspan) }, h('div', { class: 'det-grade' },
      h('div', null, h('label', { text: 'Nome nas fórmulas' }), h('input', { class: 'fx', value: l.nome, dataRenome: `l:${l.id}:nome` })),
      h('div', null, h('label', { text: 'Formato do valor' }), selFmt(`l:${l.id}:fmtValor`, l.fmtValor, 'Formato do valor')),
      h('div', null, h('label', { text: 'Formato do resultado' }), selFmt(`l:${l.id}:fmt`, l.fmt, 'Formato do resultado')),
      h('div', null, h('label', { text: 'Resumo' }), h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: l.destaque, dataAlvo: `l:${l.id}:destaque` }), 'Mostrar no resumo lateral')),
      h('div', { class: 'largo' }, h('label', { text: 'Nota / fonte (aparece no ⓘ)' }), h('textarea', { rows: 2, value: l.nota || '', dataAlvo: `l:${l.id}:nota` })),
      h('div', { class: 'largo dica', text: `Use ${l.nome} para o resultado, ${l.nome}.qtd e ${l.nome}.valor para as colunas. Usado em ${usosDe(orc(), l.nome)} fórmula(s).` }))));
  }

  // ───────────────────────── parâmetros ─────────────────────────
  function gruposDe(o) {
    const g = (o.grupos || []).slice();
    o.parametros.forEach(p => { if (!g.includes(p.grupo || 'Geral')) g.push(p.grupo || 'Geral'); });
    return g.length ? g : ['Geral'];
  }
  function renderParametros(o) {
    const grupos = gruposDe(o);
    const cards = grupos.map((g, gi) => {
      const ps = o.parametros.filter(p => (p.grupo || 'Geral') === g);
      const tbody = h('tbody');
      ps.forEach((p, i) => {
        tbody.append(h('tr', null,
          h('td', { style: 'width:190px' }, h('input', { class: 'c fx', value: p.nome, dataRenome: `p:${p.id}:nome`, 'aria-label': 'Nome' })),
          h('td', null, h('input', { class: 'c', value: p.desc, dataAlvo: `p:${p.id}:desc`, 'aria-label': 'Descrição' }), p.nota ? h('span', { class: 'nota-i', title: p.nota, text: 'ⓘ' }) : null),
          h('td', { style: 'width:260px' }, h('input', { class: 'c fx', value: p.formula, dataAlvo: `p:${p.id}:formula`, 'aria-label': 'Valor ou fórmula' })),
          h('td', { class: 'c-res' }, h('div', { class: 'res', dataOut: 'p:' + p.id, dataFmt: p.formato })),
          h('td', { style: 'width:90px' }, selFmt(`p:${p.id}:formato`, p.formato, 'Formato')),
          h('td', { class: 'c-ac' },
            h('button', { class: 'ico', type: 'button', dataAcao: 'det-param', dataId: p.id, title: 'Nota e grupo', 'aria-label': 'Nota e grupo', text: '⋯' }),
            h('button', { class: 'ico', type: 'button', dataAcao: 'mover-param', dataId: p.id, dataDir: '-1', disabled: i === 0, 'aria-label': 'Subir', text: '↑' }),
            h('button', { class: 'ico', type: 'button', dataAcao: 'mover-param', dataId: p.id, dataDir: '1', disabled: i === ps.length - 1, 'aria-label': 'Descer', text: '↓' }),
            h('button', { class: 'ico perigo', type: 'button', dataAcao: 'excluir-param', dataId: p.id, 'aria-label': 'Excluir', text: '✕' }))));
        if (S.detParam.has(p.id)) {
          tbody.append(h('tr', { class: 'det' }, h('td', { colspan: '6' }, h('div', { class: 'det-grade' },
            h('div', null, h('label', { text: 'Grupo' }), h('select', { dataAlvo: `p:${p.id}:grupo`, dataRerender: '1' }, grupos.map(x => h('option', { value: x, selected: x === g, text: x })))),
            h('div', { class: 'largo' }, h('label', { text: 'Nota / fonte' }), h('textarea', { rows: 2, value: p.nota || '', dataAlvo: `p:${p.id}:nota` })),
            h('div', { class: 'largo dica', text: `Usado em ${usosDe(o, p.nome)} fórmula(s).` })))));
        }
      });
      return h('section', { class: 'cartao' },
        h('div', { class: 'cab' }, h('h2', null, h('input', { class: 'titulo-ed', value: g, dataGrupo: g, 'aria-label': 'Nome do grupo' })),
          h('button', { class: 'ico', type: 'button', dataAcao: 'mover-grupo', dataGrupo: g, dataDir: '-1', disabled: gi === 0, 'aria-label': 'Subir grupo', text: '↑' }),
          h('button', { class: 'ico', type: 'button', dataAcao: 'mover-grupo', dataGrupo: g, dataDir: '1', disabled: gi === grupos.length - 1, 'aria-label': 'Descer grupo', text: '↓' }),
          h('button', { class: 'ico perigo', type: 'button', dataAcao: 'excluir-grupo', dataGrupo: g, 'aria-label': 'Excluir grupo', text: '✕' })),
        h('div', { class: 'tab-wrap' }, h('table', { class: 't' },
          h('thead', null, h('tr', null, h('th', { text: 'Nome' }), h('th', { text: 'Descrição' }), h('th', { text: 'Valor ou fórmula' }), h('th', { class: 'num', text: 'Resultado' }), h('th', { text: 'Formato' }), h('th'))),
          tbody)),
        h('div', { class: 'rodape' }, h('button', { class: 'btn sm', type: 'button', dataAcao: 'add-param', dataGrupo: g, text: '+ Parâmetro' })));
    });
    cards.push(h('div', { class: 'rodape' }, h('button', { class: 'btn', type: 'button', dataAcao: 'add-grupo', text: '+ Grupo de parâmetros' }),
      h('span', { class: 'dica', text: 'Parâmetros podem ser números (1.681,71 · 20%) ou fórmulas que usam outros nomes.' })));
    return cards;
  }

  // ───────────────────────── proposta ─────────────────────────
  function renderProposta(o) {
    const m = o.meta || (o.meta = {});
    const campo = (id, rot, val, alvo, tipo, largo) => h('div', { class: largo ? 'largo' : null },
      h('label', { for: id, text: rot }),
      tipo === 'area' ? h('textarea', { id, rows: 4, value: val || '', dataAlvo: alvo }) : h('input', { id, type: tipo || 'text', value: val == null ? '' : val, dataAlvo: alvo }));
    const linhasPrincipais = todasLinhas(o).map(x => x.l);
    return h('div', null,
      h('section', { class: 'cartao' }, h('div', { class: 'cab' }, h('h2', { text: 'Dados da proposta' })), h('div', { class: 'corpo' }, h('div', { class: 'form-grade' },
        campo('pn', 'Nome do orçamento', o.nome, 'o:nome', 'text', true),
        campo('pc', 'Cliente (tomador)', m.cliente, 'm:cliente'),
        campo('pj', 'CNPJ do cliente', m.cnpj, 'm:cnpj'),
        campo('ps', 'Serviço', m.servico, 'm:servico'),
        campo('pl', 'Local da prestação', m.local, 'm:local'),
        campo('pd', 'Data', m.data, 'm:data', 'date'),
        campo('pv', 'Validade (dias)', m.validadeDias, 'm:validadeDias', 'number'),
        campo('pr', 'Responsável', m.responsavel, 'm:responsavel'),
        h('div', null, h('label', { for: 'pp', text: 'Valor principal (destaque do resumo)' }),
          h('select', { id: 'pp', dataAlvo: 'o:principal', dataRerender: '1' }, linhasPrincipais.map(l => h('option', { value: l.nome, selected: l.nome === o.principal, text: l.desc + ' (' + l.nome + ')' })))),
        campo('po', 'Observações (saem na impressão)', m.observacoes, 'm:observacoes', 'area', true)))),
      h('section', { class: 'cartao' }, h('div', { class: 'cab' }, h('h2', { text: 'Imprimir ou salvar em PDF' })), h('div', { class: 'corpo' },
        h('p', { style: 'margin:0 0 10px;color:var(--steel)', text: 'Na janela de impressão, escolha "Salvar como PDF" para gerar o arquivo.' }),
        h('div', { class: 'acoes' },
          h('button', { class: 'btn pri', type: 'button', dataAcao: 'imprimir', dataModo: 'completo', text: 'Planilha de custos completa' }),
          h('button', { class: 'btn', type: 'button', dataAcao: 'imprimir', dataModo: 'resumo', text: 'Resumo para o cliente' })))));
  }

  // ───────────────────────── reforma ano a ano ─────────────────────────
  function renderReforma(o) {
    const s = o.simulacao || (o.simulacao = { de: 2026, ate: 2033, nomes: ['total_nota'] });
    return h('div', null,
      h('section', { class: 'cartao' }, h('div', { class: 'cab' }, h('h2', { text: 'Transição da Reforma Tributária (EC 132/2023 e LC 214/2025)' })),
        h('div', { class: 'corpo' },
          h('p', { style: 'margin:0 0 8px', text: 'O mesmo orçamento recalculado para cada ano, trocando só o parâmetro "ano". As alíquotas e fases ficam em Parâmetros › Reforma Tributária e podem ser alteradas.' }),
          h('ul', { style: 'margin:0 0 10px;padding-left:18px;color:var(--steel);font-size:12.5px' },
            h('li', { text: '2026: teste — CBS 0,9% e IBS 0,1% destacados, compensados com PIS/COFINS.' }),
            h('li', { text: '2027–2028: CBS integral (PIS e COFINS extintos); IBS 0,1%.' }),
            h('li', { text: '2029–2032: IBS sobe (10%, 20%, 30%, 40%) e ISS cai na mesma proporção.' }),
            h('li', { text: '2033: IBS integral; ISS extinto.' })),
          h('div', { class: 'form-grade', style: 'margin-bottom:12px' },
            h('div', null, h('label', { text: 'De (ano)' }), h('input', { type: 'number', value: s.de, dataAlvo: 'o:simulacao.de' })),
            h('div', null, h('label', { text: 'Até (ano)' }), h('input', { type: 'number', value: s.ate, dataAlvo: 'o:simulacao.ate' })),
            h('div', { class: 'largo' }, h('label', { text: 'Colunas (nomes separados por vírgula)' }), h('input', { class: 'fx', value: (s.nomes || []).join(', '), dataAlvo: 'o:simulacao.nomes' }))),
          h('div', { class: 'tab-wrap', id: 'tab-anos' }))));
  }

  function renderTabelaAnos(o) {
    const s = o.simulacao || {};
    let de = Number(s.de) || 2026, ate = Number(s.ate) || 2033;
    if (ate < de) [de, ate] = [ate, de];
    if (ate - de > 30) ate = de + 30;
    const anos = []; for (let a = de; a <= ate; a++) anos.push(a);
    const nomes = (s.nomes || []).filter(n => S.calc && S.calc.existe(n));
    const sim = E.simularAnos(o, anos, nomes);
    const anoAtual = S.calc ? S.calc.valor('ano') : NaN;
    const ref = o.principal && S.calc && S.calc.existe(o.principal) ? E.simularAnos(o, anos, [o.principal]) : null;
    const max = ref ? Math.max(...ref.map(r => r[o.principal]).filter(isFinite)) : 0;
    const base = ref ? ref[0][o.principal] : 0;
    return h('table', { class: 't ano' },
      h('thead', null, h('tr', null, h('th', { text: 'Ano' }), nomes.map(n => h('th', { class: 'num', text: rotuloDe(o, n).t })),
        ref ? h('th', { class: 'num', text: 'Variação vs ' + de }) : null)),
      h('tbody', null, sim.map((r, i) => h('tr', { class: r.ano === anoAtual ? 'atual' : null },
        h('td', null, h('button', { class: 'btn sm', type: 'button', dataAcao: 'usar-ano', dataAno: String(r.ano), title: 'Usar este ano no orçamento', text: String(r.ano) })),
        nomes.map(n => h('td', { class: 'num', text: E.fmt(r[n], rotuloDe(o, n).f) })),
        ref ? h('td', { class: 'num' }, h('span', { text: base ? E.fmt(ref[i][o.principal] / base - 1, 'pct') : '—' }),
          h('div', { class: 'barra', style: `width:${max > 0 ? Math.max(2, ref[i][o.principal] / max * 100) : 0}%` })) : null))));
  }

  // ───────────────────────── ajuda ─────────────────────────
  function renderAjuda(o) {
    const cat = catalogoNomes(o);
    const grupo = (tit, filtro) => h('div', null, h('h3', { text: tit }), h('div', { class: 'nomes' },
      cat.filter(filtro).map(x => h('button', { type: 'button', dataAcao: 'copiar-nome', dataNome: x.n, title: x.d, text: x.n }))));
    return h('section', { class: 'cartao ajuda' }, h('div', { class: 'cab' }, h('h2', { text: 'Como escrever fórmulas' })), h('div', { class: 'corpo' },
      h('p', { style: 'margin-top:0', html: 'Toda célula aceita um número ou uma fórmula. Números em formato brasileiro: <code>1.681,71</code>, <code>1681,71</code> ou <code>20%</code>. O sinal <code>=</code> no início é opcional.' }),
      h('h3', { text: 'Referências' }),
      h('ul', null,
        h('li', { html: '<code>qtd</code> e <code>valor</code>: colunas da própria linha. Ex.: <code>qtd*valor</code>, <code>qtd*valor/12</code>.' }),
        h('li', { html: '<code>nome_da_linha</code>: resultado de outra linha; <code>nome_da_linha.qtd</code> e <code>.valor</code>: colunas dela.' }),
        h('li', { html: '<code>NOME_DO_BLOCO</code>: total do bloco; <code>NOME_DO_BLOCO.valor</code>: soma da coluna de valor (ex.: soma dos % dos encargos).' }),
        h('li', { html: '<code>nome_do_parametro</code>: valor do parâmetro.' })),
      h('h3', { text: 'Operadores e funções' }),
      h('p', { html: '<code>+ - * / ^ ( )</code> · comparações <code>= &lt;&gt; &lt; &gt; &lt;= &gt;=</code> · argumentos separados por <code>;</code><br>' +
        '<code>SE(condição; se_sim; se_não)</code> · <code>SOMA(a; b; …)</code> · <code>MIN</code> · <code>MAX</code> · <code>ARRED(x; casas)</code> · <code>ABS</code> · <code>E</code> · <code>OU</code> · <code>NAO</code>' }),
      h('h3', { text: 'Exemplos' }),
      h('ul', null,
        h('li', { html: 'Adicional noturno: <code>piso_porteiro/horas_mes*pct_adic_noturno*horas_noturnas*(1+dsr_dias/26)</code>' }),
        h('li', { html: 'Tributo por dentro: <code>valor*fatura_sem_cbs_ibs</code>, com <code>fatura_sem_cbs_ibs = preco_sem_tributos/(1-TRIB_DENTRO.valor)</code>' }),
        h('li', { html: 'Regra por ano: <code>SE(ano&gt;=2027;0%;0,65%)</code>' })),
      h('p', { html: 'Ao digitar numa fórmula aparecem sugestões de nomes (↑ ↓ e Enter). Trocar um nome atualiza todas as fórmulas que o usam. A coluna <b>Σ</b> decide se a linha entra no total do bloco.' }),
      h('h2', { style: 'font-size:14px;margin:20px 0 0', text: 'Nomes deste orçamento (clique para copiar)' }),
      grupo('Parâmetros', x => x.tipo === 'Parâmetro'),
      grupo('Totais de blocos', x => x.tipo === 'Bloco'),
      grupo('Linhas', x => x.tipo.startsWith('Linha'))));
  }

  // ───────────────────────── resumo lateral ─────────────────────────
  function renderLado(o, c) {
    const principal = o.principal || 'total_nota';
    const rp = rotuloDe(o, principal);
    const pAno = o.parametros.find(p => p.nome.toLowerCase() === 'ano');
    const regime = { simples: 'Simples Nacional', normal: 'Regime normal', branco: 'Modelo próprio' }[o.modelo] || '';
    const itens = [];
    o.blocos.filter(b => b.resumo).forEach(b => itens.push(h('li', null, h('span', { text: b.titulo.replace(/^Módulo \d+ — /, '') }), h('span', { text: E.fmt(c.totalBloco(b), 'moeda') }))));
    todasLinhas(o).filter(x => x.l.destaque && x.l.nome !== principal).forEach(({ l }) => itens.push(h('li', { class: 'dest' }, h('span', { text: l.desc }), h('span', { text: E.fmt(c.v(`l:${l.id}:r`), l.fmt) }))));
    const nErros = (c.problemas || []).length + listaErros(o, c).length;
    return [
      h('div', { class: 'res-card' },
        h('div', { class: 'rot', text: rp.t }),
        h('div', { class: 'grande', text: E.fmt(c.valor(principal), rp.f) }),
        h('div', { class: 'sub', text: [regime, o.meta && o.meta.cliente].filter(Boolean).join(' · ') }),
        pAno ? h('div', { class: 'ano-box' }, h('label', { for: 'ano-lado', text: 'Ano de faturamento' }),
          h('input', { id: 'ano-lado', type: 'number', min: '2020', max: '2050', value: pAno.formula, dataAlvo: `p:${pAno.id}:formula`, dataRerender: '1' }),
          h('button', { class: 'btn sm esc', type: 'button', dataAcao: 'aba', dataAba: 'reforma', text: 'Ano a ano' })) : null,
        h('details', { class: 'res-det', open: S.resumoAberto },
          h('summary', { text: 'Composição e indicadores' }),
          h('ul', { class: 'res-lista' }, itens))),
      nErros ? h('div', { class: 'aviso erro', text: `${nErros} problema(s) nas fórmulas — veja o topo da planilha.` }) : null,
      Armazem.modo === 'memoria' ? h('div', { class: 'aviso alerta', text: 'Este navegador não está guardando os dados. Use Exportar para salvar o arquivo.' }) : null,
    ].filter(Boolean);
  }

  // ───────────────────────── impressão ─────────────────────────
  function imprimir(modo) {
    const o = orc(); if (!o) return;
    const c = E.calcular(o);
    const m = o.meta || {};
    const v = (k, f) => E.fmt(c.v(k), f);
    let html = `<div class="imp"><h1>${esc(modo === 'resumo' ? 'Proposta de preço' : 'Planilha de custos e formação de preço')}</h1>`;
    html += `<div class="meta">${[['Cliente', m.cliente], ['CNPJ', m.cnpj], ['Serviço', m.servico], ['Local', m.local], ['Data', dataBR(m.data)],
      ['Validade', m.validadeDias ? m.validadeDias + ' dias' : ''], ['Responsável', m.responsavel], ['Referência', o.nome]]
      .filter(x => x[1]).map(x => `<div><b>${esc(x[0])}:</b> ${esc(x[1])}</div>`).join('')}</div>`;
    const blocos = modo === 'resumo' ? o.blocos.filter(b => b.resumo || b.ref === 'RESUMO') : o.blocos;
    if (modo === 'resumo') {
      html += '<table><thead><tr><th>Composição</th><th class="num">Valor mensal (R$)</th></tr></thead><tbody>';
      o.blocos.filter(b => b.resumo).forEach(b => { html += `<tr><td>${esc(b.titulo)}</td><td class="num">${esc(v('b:' + b.id, 'moeda'))}</td></tr>`; });
      html += '</tbody></table>';
      const res = o.blocos.find(b => b.ref === 'RESUMO');
      if (res) {
        html += '<h2>' + esc(res.titulo) + '</h2><table><tbody>';
        res.linhas.forEach(l => { html += `<tr class="${l.destaque ? 'tot' : ''}"><td>${esc(l.desc)}</td><td class="num">${esc(v(`l:${l.id}:r`, l.fmt))}</td></tr>`; });
        html += '</tbody></table>';
      }
    } else {
      blocos.forEach(b => {
        const q = b.colQtd !== '' && b.colQtd != null, va = b.colValor !== '' && b.colValor != null;
        html += `<h2>${esc(b.titulo)}</h2><table><thead><tr><th>Cód.</th><th>Descrição</th>${q ? `<th class="num">${esc(b.colQtd)}</th>` : ''}${va ? `<th class="num">${esc(b.colValor)}</th>` : ''}<th class="num">Valor</th></tr></thead><tbody>`;
        b.linhas.forEach(l => {
          html += `<tr><td>${esc(l.cod)}</td><td>${esc(l.desc)}</td>${q ? `<td class="num">${esc(v(`l:${l.id}:qtd`, 'num'))}</td>` : ''}${va ? `<td class="num">${esc(v(`l:${l.id}:valor`, l.fmtValor))}</td>` : ''}<td class="num">${esc(v(`l:${l.id}:r`, l.fmt))}</td></tr>`;
        });
        if (!b.semTotal) html += `<tr class="tot"><td></td><td>Total</td>${q ? '<td></td>' : ''}${va ? `<td class="num">${b.linhas.length && b.linhas.every(l => l.fmtValor === 'pct') && !b.total ? esc(E.fmt(c.valorBloco(b), 'pct')) : ''}</td>` : ''}<td class="num">${esc(v('b:' + b.id, 'moeda'))}</td></tr>`;
        html += '</tbody></table>';
      });
    }
    const rp = rotuloDe(o, o.principal || 'total_nota');
    html += `<div class="final">${esc(rp.t)}: ${esc(E.fmt(c.valor(o.principal || 'total_nota'), rp.f))}</div>`;
    if (m.observacoes) html += `<p style="white-space:pre-wrap;margin-top:10px">${esc(m.observacoes)}</p>`;
    html += `<div class="rod">Valores mensais em reais. Tributos conforme parâmetros do orçamento (ano ${esc(E.fmt(c.valor('ano'), 'num'))}). Emitido em ${esc(new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}.</div></div>`;
    $('#impressao').innerHTML = html;
    setTimeout(() => window.print(), 50);
  }

  // ───────────────────────── arquivos ─────────────────────────
  function baixar(nome, texto) {
    const a = h('a', { href: URL.createObjectURL(new Blob([texto], { type: 'application/json' })), download: nome });
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function nomeArquivo(o) {
    return (o.nome || 'orcamento').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').slice(0, 60) + '.json';
  }
  function importar() {
    const inp = h('input', { type: 'file', accept: '.json,application/json' });
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        const lista = Array.isArray(d.orcamentos) ? d.orcamentos : (d.blocos ? [d] : []);
        const validos = lista.filter(x => x && Array.isArray(x.blocos) && Array.isArray(x.parametros));
        if (!validos.length) throw new Error('arquivo sem orçamento');
        validos.forEach(x => {
          if (S.lista.some(y => y.id === x.id)) { x.id = M.uid('o'); x.nome = (x.nome || '') + ' (importado)'; }
          x.atualizadoEm = agora();
          S.lista.push(x);
        });
        S.atualId = validos[validos.length - 1].id; S.aba = 'planilha';
        tocar(); render(); toast(`${validos.length} orçamento(s) importado(s).`);
      } catch (e) { toast('Não foi possível importar: ' + e.message, 4000); }
    };
    inp.click();
  }

  // ───────────────────────── ações ─────────────────────────
  function mover(arr, i, dir) { const j = i + dir; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
  function proxCod(b) {
    const ult = b.linhas[b.linhas.length - 1];
    if (ult && /^[A-Z]$/.test(ult.cod) && ult.cod !== 'Z') return String.fromCharCode(ult.cod.charCodeAt(0) + 1);
    return String(b.linhas.length + 1);
  }
  function confirmarExclusao(nome, oque) {
    const n = usosDe(orc(), nome);
    return window.confirm(n ? `${oque} "${nome}" é usado em ${n} fórmula(s), que vão dar erro. Excluir mesmo assim?` : `Excluir ${oque.toLowerCase()} "${nome}"?`);
  }

  const ACOES = {
    aba: d => { S.aba = d.aba; render(); },
    novo: () => { S.aba = 'novo'; render(); },
    criar: d => {
      const mod = M.MODELOS.find(x => x.id === d.modelo); if (!mod) return;
      const o = mod.criar();
      S.lista.push(o); S.atualId = o.id; S.aba = 'planilha'; S.hist = [];
      tocar(); render(); toast('Orçamento criado a partir do modelo ' + mod.titulo + '.');
    },
    duplicar: () => {
      const o = clone(orc()); o.id = M.uid('o'); o.nome = 'Cópia de ' + (o.nome || 'orçamento'); o.criadoEm = o.atualizadoEm = agora();
      S.lista.push(o); S.atualId = o.id; tocar(); render(); toast('Orçamento duplicado.');
    },
    'excluir-orc': () => {
      const o = orc();
      if (!window.confirm(`Excluir o orçamento "${o.nome}"? Exporte antes se quiser guardar uma cópia.`)) return;
      S.excluidos[o.id] = agora();
      S.lista = S.lista.filter(x => x.id !== o.id);
      S.atualId = S.lista.length ? S.lista[S.lista.length - 1].id : null;
      if (!S.atualId) S.aba = 'novo';
      tocar(); render();
    },
    desfazer: () => desfazer(),
    exportar: () => { const o = orc(); baixar(nomeArquivo(o), JSON.stringify({ app: 'gcos-precificacao', versao: 1, orcamentos: [o] }, null, 2)); },
    importar: () => importar(),
    imprimir: d => imprimir(d.modo),
    'toggle-bloco': d => { const { b } = acharBloco(d.id); b.aberto = b.aberto === false; tocar(); render(); },
    'cfg-bloco': d => { S.cfgBloco.has(d.id) ? S.cfgBloco.delete(d.id) : S.cfgBloco.add(d.id); const x = acharBloco(d.id); if (x) x.b.aberto = true; render(); },
    'mover-bloco': d => { snapshot(); const { i } = acharBloco(d.id); mover(orc().blocos, i, Number(d.dir)); tocar(); render(); },
    'excluir-bloco': d => {
      const { b, i } = acharBloco(d.id);
      if (!confirmarExclusao(b.ref, 'O bloco')) return;
      snapshot(); orc().blocos.splice(i, 1); tocar(); render();
    },
    'add-bloco': () => {
      const titulo = window.prompt('Título do novo bloco:', 'Novo bloco'); if (!titulo) return;
      snapshot();
      const o = orc();
      const b = { id: M.uid('b'), ref: E.nomeLivre(o, titulo, true), titulo, descricao: '', colQtd: 'Qtde.', colValor: 'Valor (R$)', total: '', resumo: false, semTotal: false, aberto: true, linhas: [] };
      b.linhas.push({ id: M.uid('l'), cod: 'A', desc: 'Novo item', nome: E.nomeLivre(o, 'item'), qtd: '1', valor: '0', formula: 'qtd*valor', fmtValor: 'moeda', fmt: 'moeda', soma: true, destaque: false, nota: '' });
      const iRes = o.blocos.findIndex(x => x.ref === 'RESUMO');
      o.blocos.splice(iRes >= 0 ? iRes : o.blocos.length, 0, b);
      tocar(); render();
      toast(`Bloco criado. Para entrar no preço, some ${b.ref} na fórmula do custo direto (bloco RESUMO).`, 6000);
    },
    'add-linha': d => {
      snapshot();
      const { b } = acharBloco(d.bloco);
      const o = orc();
      const temQtd = b.colQtd !== '' && b.colQtd != null;
      const temVal = b.colValor !== '' && b.colValor != null;
      const l = { id: M.uid('l'), cod: proxCod(b), desc: 'Novo item', nome: E.nomeLivre(o, 'item'), qtd: temQtd ? '1' : '', valor: temVal ? '0' : '',
        formula: temQtd && temVal ? 'qtd*valor' : (temVal ? 'valor' : '0'), fmtValor: 'moeda', fmt: 'moeda', soma: true, destaque: false, nota: '' };
      if (b.linhas.length && b.linhas.every(x => x.fmtValor === 'pct')) { l.fmtValor = 'pct'; l.valor = '0%'; const f = b.linhas[0].formula; if (/^valor\*/.test(f)) l.formula = f; }
      b.linhas.push(l); tocar(); render();
      const inp = $(`[data-alvo="l:${l.id}:desc"]`); if (inp) { inp.focus(); inp.select(); }
    },
    'mover-linha': d => { snapshot(); const { b, i } = acharLinha(d.id); mover(b.linhas, i, Number(d.dir)); tocar(); render(); },
    'dup-linha': d => {
      snapshot(); const { b, l, i } = acharLinha(d.id);
      const n = clone(l); n.id = M.uid('l'); n.nome = E.nomeLivre(orc(), l.nome); n.desc = l.desc + ' (cópia)';
      b.linhas.splice(i + 1, 0, n); tocar(); render();
    },
    'excluir-linha': d => {
      const { b, l, i } = acharLinha(d.id);
      if (!confirmarExclusao(l.nome, 'A linha')) return;
      snapshot(); b.linhas.splice(i, 1); tocar(); render();
    },
    'det-linha': d => { S.detLinha.has(d.id) ? S.detLinha.delete(d.id) : S.detLinha.add(d.id); render(); },
    'det-param': d => { S.detParam.has(d.id) ? S.detParam.delete(d.id) : S.detParam.add(d.id); render(); },
    'add-param': d => {
      snapshot(); const o = orc();
      const p = { id: M.uid('p'), nome: E.nomeLivre(o, 'novo parametro'), desc: 'Novo parâmetro', formula: '0', formato: 'num', nota: '', grupo: d.grupo };
      const ult = o.parametros.map(x => x.grupo).lastIndexOf(d.grupo);
      o.parametros.splice(ult >= 0 ? ult + 1 : o.parametros.length, 0, p);
      tocar(); render();
    },
    'mover-param': d => {
      snapshot(); const o = orc(); const { p } = acharParam(d.id);
      const mesmos = o.parametros.filter(x => (x.grupo || 'Geral') === (p.grupo || 'Geral'));
      const j = mesmos.indexOf(p) + Number(d.dir); if (j < 0 || j >= mesmos.length) return;
      const a = o.parametros.indexOf(p), b2 = o.parametros.indexOf(mesmos[j]);
      [o.parametros[a], o.parametros[b2]] = [o.parametros[b2], o.parametros[a]];
      tocar(); render();
    },
    'excluir-param': d => {
      const { p, i } = acharParam(d.id);
      if (!confirmarExclusao(p.nome, 'O parâmetro')) return;
      snapshot(); orc().parametros.splice(i, 1); tocar(); render();
    },
    'add-grupo': () => {
      const nome = window.prompt('Nome do novo grupo de parâmetros:'); if (!nome) return;
      const o = orc(); o.grupos = gruposDe(o);
      if (o.grupos.includes(nome)) { toast('Esse grupo já existe.'); return; }
      snapshot(); o.grupos.push(nome);
      o.parametros.push({ id: M.uid('p'), nome: E.nomeLivre(o, 'novo parametro'), desc: 'Novo parâmetro', formula: '0', formato: 'num', nota: '', grupo: nome });
      tocar(); render();
    },
    'mover-grupo': d => { snapshot(); const o = orc(); o.grupos = gruposDe(o); mover(o.grupos, o.grupos.indexOf(d.grupo), Number(d.dir)); tocar(); render(); },
    'excluir-grupo': d => {
      const o = orc();
      if (o.parametros.some(p => (p.grupo || 'Geral') === d.grupo)) { toast('Mova ou exclua os parâmetros do grupo antes (⋯ › Grupo).', 4000); return; }
      snapshot(); o.grupos = gruposDe(o).filter(g => g !== d.grupo); tocar(); render();
    },
    'usar-ano': d => {
      const p = orc().parametros.find(x => x.nome.toLowerCase() === 'ano'); if (!p) return;
      snapshot(); p.formula = d.ano; tocar(); render();
    },
    'copiar-nome': async d => {
      try { await navigator.clipboard.writeText(d.nome); toast('Copiado: ' + d.nome); }
      catch (e) { toast('Nome: ' + d.nome); }
    },
  };

  // ───────────────────────── edição de campos ─────────────────────────
  function aplicarCampo(alvo, el) {
    const o = orc(); if (!o) return;
    const [tipo, id, campo] = alvo.split(':');
    const val = el.type === 'checkbox' ? el.checked : el.value;
    if (tipo === 'l') { const x = acharLinha(id); if (x) x.l[campo] = val; }
    else if (tipo === 'b') { const x = acharBloco(id); if (x) x.b[campo] = val; }
    else if (tipo === 'p') { const x = acharParam(id); if (x) x.p[campo] = val; }
    else if (tipo === 'm') { o.meta = o.meta || {}; o.meta[id] = val; }
    else if (tipo === 'o') {
      if (id === 'simulacao.de' || id === 'simulacao.ate') o.simulacao[id.split('.')[1]] = Number(val);
      else if (id === 'simulacao.nomes') o.simulacao.nomes = String(val).split(/[,;\s]+/).filter(Boolean);
      else o[id] = val;
      if (id === 'nome') { const op = $(`#sel-orc option[value="${o.id}"]`); if (op) op.textContent = val; }
    }
    tocar();
  }

  function ligarEventos() {
    const app = $('#app');
    app.addEventListener('focusin', ev => { if (ev.target.matches('[data-alvo],[data-renome],[data-grupo]')) snapshot(); });
    app.addEventListener('input', ev => {
      const el = ev.target;
      const alvo = el.getAttribute('data-alvo');
      if (alvo && el.type !== 'checkbox' && el.tagName !== 'SELECT') {
        aplicarCampo(alvo, el);
        atualizarSaidas();
        if (el.classList.contains('fx')) abrirAC(el);
      }
    });
    app.addEventListener('change', ev => {
      const el = ev.target;
      if (el.id === 'sel-orc') { S.atualId = el.value; S.aba = S.aba === 'novo' ? 'planilha' : S.aba; S.hist = []; salvar(); render(); return; }
      const alvo = el.getAttribute('data-alvo');
      if (alvo && (el.type === 'checkbox' || el.tagName === 'SELECT')) { snapshot(); aplicarCampo(alvo, el); }
      if (alvo && el.hasAttribute('data-rerender')) { render(); return; }
      if (alvo && (el.type === 'checkbox' || el.tagName === 'SELECT')) atualizarSaidas();
      const ren = el.getAttribute('data-renome');
      if (ren) {
        const [tipo, id, campo] = ren.split(':');
        const obj = tipo === 'l' ? acharLinha(id).l : tipo === 'b' ? acharBloco(id).b : acharParam(id).p;
        renomearItem(obj, campo, el.value, el);
        return;
      }
      const g = el.getAttribute('data-grupo');
      if (g != null && el.tagName === 'INPUT') {
        const novo = el.value.trim(); const o = orc();
        if (!novo || novo === g) { el.value = g; return; }
        if (gruposDe(o).includes(novo)) { toast('Já existe um grupo com esse nome.'); el.value = g; return; }
        o.grupos = gruposDe(o).map(x => (x === g ? novo : x));
        o.parametros.forEach(p => { if ((p.grupo || 'Geral') === g) p.grupo = novo; });
        tocar(); render();
      }
    });
    app.addEventListener('click', ev => {
      const el = ev.target.closest('[data-acao]');
      if (!el || el.disabled) return;
      const f = ACOES[el.getAttribute('data-acao')];
      if (f) { ev.preventDefault(); f(Object.assign({}, el.dataset)); }
    });
    app.addEventListener('keydown', ev => {
      if (acTeclas(ev)) return;
      if (ev.key === 'Enter' && ev.target.matches('input[data-renome],input[data-grupo]')) ev.target.blur();
    });
    app.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('res-det')) S.resumoAberto = ev.target.open; }, true);
    app.addEventListener('focusout', ev => { if (ev.target.classList && ev.target.classList.contains('fx')) setTimeout(fecharAC, 150); });
    document.addEventListener('keydown', ev => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.target.matches('input,textarea')) { ev.preventDefault(); desfazer(); }
    });
    window.addEventListener('beforeunload', () => { if (S.timerSalvar) salvar(); });
    window.addEventListener('scroll', posicionarAC, true);
    window.addEventListener('resize', posicionarAC);
  }

  // ───────────────────────── autocompletar de nomes ─────────────────────────
  const AC = { el: null, inp: null, itens: [], sel: 0, ini: 0, fim: 0 };
  const FUNC = ['SE', 'SOMA', 'MIN', 'MAX', 'ARRED', 'ABS', 'E', 'OU', 'NAO'];
  function abrirAC(inp) {
    const o = orc(); if (!o) return;
    const pos = inp.selectionStart || 0;
    const m = /[A-Za-z_À-ÿ][\wÀ-ÿ]*(\.[\w]*)?$/.exec(inp.value.slice(0, pos));
    if (!m) { fecharAC(); return; }
    const pal = m[0].toLowerCase();
    let cands;
    if (pal.includes('.')) {
      const base = pal.split('.')[0];
      if (!E.indexar(o).nomes.has(base)) { fecharAC(); return; }
      cands = ['qtd', 'valor'].map(c => ({ n: m[0].split('.')[0] + '.' + c, d: c === 'qtd' ? 'quantidade' : 'valor' })).filter(x => x.n.toLowerCase().startsWith(pal));
    } else {
      const todos = catalogoNomes(o).concat(FUNC.map(f => ({ n: f, d: 'função', f: true })), [{ n: 'qtd', d: 'coluna da linha' }, { n: 'valor', d: 'coluna da linha' }]);
      cands = todos.filter(x => x.n.toLowerCase().startsWith(pal)).concat(todos.filter(x => !x.n.toLowerCase().startsWith(pal) && pal.length >= 3 && x.n.toLowerCase().includes(pal)));
    }
    cands = cands.filter(x => x.n.toLowerCase() !== pal).slice(0, 12);
    if (!cands.length) { fecharAC(); return; }
    AC.inp = inp; AC.itens = cands; AC.sel = 0; AC.ini = pos - m[0].length; AC.fim = pos;
    if (!AC.el) { AC.el = h('div', { class: 'ac', role: 'listbox' }); document.body.appendChild(AC.el); }
    AC.el.replaceChildren(...cands.map((x, i) => {
      const d = h('div', { role: 'option', class: i === 0 ? 'sel' : null }, h('b', { text: x.n }), h('span', { text: x.d || '' }));
      d.addEventListener('mousedown', ev => { ev.preventDefault(); AC.sel = i; aceitarAC(); });
      return d;
    }));
    AC.el.hidden = false;
    posicionarAC();
  }
  function posicionarAC() {
    if (!AC.el || AC.el.hidden || !AC.inp) return;
    if (!document.body.contains(AC.inp)) { fecharAC(); return; }
    const r = AC.inp.getBoundingClientRect();
    AC.el.style.left = Math.max(4, Math.min(r.left, window.innerWidth - 260)) + 'px';
    AC.el.style.top = (r.bottom + 2) + 'px';
  }
  function fecharAC() { if (AC.el) AC.el.hidden = true; AC.inp = null; }
  function aceitarAC() {
    const x = AC.itens[AC.sel]; const inp = AC.inp; if (!x || !inp) return;
    const ins = x.n + (x.f ? '(' : '');
    inp.value = inp.value.slice(0, AC.ini) + ins + inp.value.slice(AC.fim);
    const p = AC.ini + ins.length;
    inp.setSelectionRange(p, p);
    fecharAC();
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    fecharAC();
  }
  function acTeclas(ev) {
    if (!AC.el || AC.el.hidden || ev.target !== AC.inp) return false;
    const n = AC.itens.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      AC.sel = (AC.sel + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n;
      Array.from(AC.el.children).forEach((c, i) => c.classList.toggle('sel', i === AC.sel));
      ev.preventDefault(); return true;
    }
    if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); aceitarAC(); return true; }
    if (ev.key === 'Escape') { fecharAC(); ev.preventDefault(); return true; }
    return false;
  }

  // ───────────────────────── início ─────────────────────────
  async function iniciar() {
    ligarEventos();
    await Armazem.iniciar();
    try {
      const d = await Armazem.carregar();
      if (d && Array.isArray(d.orcamentos)) {
        S.lista = d.orcamentos.filter(x => x && Array.isArray(x.blocos));
        S.excluidos = d.excluidos || {};
        S.atualId = S.lista.some(x => x.id === d.atual) ? d.atual : (S.lista[S.lista.length - 1] || {}).id || null;
      }
      S.status = Armazem.modo === 'area' ? 'Dados da sua conta' : Armazem.modo === 'local' ? 'Dados neste navegador' : 'Sem armazenamento';
    } catch (e) {
      S.status = 'Não foi possível carregar: ' + e.message; S.statusErro = true;
    }
    if (!S.atualId) S.aba = 'novo';
    render();
  }
  iniciar();
})();
