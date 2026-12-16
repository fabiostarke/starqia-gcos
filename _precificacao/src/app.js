/*
 * STARQIA.GCOS – Precificação: interface simplificada
 *   Aba 1  Dados: Parte I (mão de obra), II (benefícios), III (insumos) → Gravar
 *   Aba 2  Precificação e Orçamento: quadro enxuto em uma página, Excel e impressão
 *   Parâmetros: encargos, lucro, tributos, jornada e dias por escala (não aparecem no orçamento)
 * Roda dentro da página /precificacao/ (iframe isolado; dados passam pela página, na conta Google)
 * ou sozinha (dados no localStorage do navegador).
 */
(function () {
  'use strict';
  const E = window.PrecEngine;
  const O = window.PrecOrcamento;
  const X = window.PrecXlsx;
  const CHAVE_LOCAL = 'gcos-precificacao-v2';
  const MODELOS = Array.isArray(window.PrecModelos) ? window.PrecModelos : [];   // modelos prontos do escritório

  // ───────────────────────── utilidades ─────────────────────────
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clone = o => JSON.parse(JSON.stringify(o));
  const agora = () => new Date().toISOString();
  const dataHoraBR = iso => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const dataBR = iso => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return d && m && a ? `${d}/${m}/${a}` : iso; };
  const horaBR = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  const NF2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const NFx = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
  const ok = v => typeof v === 'number' && isFinite(v);
  const moeda = v => (ok(v) ? (v < -0.004 ? '-R$ ' : 'R$ ') + NF2.format(Math.abs(v)) : '—');
  const pct = v => (ok(v) ? NFx.format(Math.round(v * 1e6) / 1e4) + '%' : '—');
  const numBR = v => (ok(v) ? NFx.format(v) : '');
  const pct2 = v => (ok(v) ? NF2.format(v * 100) + '%' : '—');

  function h(tag, at, ...filhos) {
    const el = document.createElement(tag);
    if (at) for (const k of Object.keys(at)) {
      const v = at[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (/^data[A-Z]/.test(k)) el.setAttribute('data-' + k.slice(4).replace(/^[A-Z]/, c => c.toLowerCase()).replace(/[A-Z]/g, m => '-' + m.toLowerCase()), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) el.appendChild(typeof f === 'string' || typeof f === 'number' ? document.createTextNode(String(f)) : f);
    return el;
  }

  function toast(msg, ms) {
    $$('.toast').forEach(x => x.remove());                       // um aviso por vez
    const t = h('div', { class: 'toast', role: 'status', text: msg });
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms || 2600);
  }

  /** "1.681,71" | "1681,71" | "1681.71" | "R$ 20" | "30%" → número */
  function lerNum(s) {
    let t = String(s == null ? '' : s).replace(/R\$|%|\s/g, '');
    if (!t) return 0;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const v = Number(t);
    return isFinite(v) ? v : 0;
  }
  // tipo de campo → (valor guardado ↔ texto mostrado)
  const CAMPO = {
    moeda: { ler: lerNum, mostrar: v => (Number(v) ? NF2.format(Number(v)) : '') },
    pct: { ler: s => lerNum(s) / 100, mostrar: v => (v || v === 0 ? NFx.format(Math.round(Number(v) * 1e6) / 1e4) : '') },
    numv: { ler: s => (String(s).trim() === '' ? null : lerNum(s)), mostrar: v => (v == null || v === '' ? '' : NFx.format(Number(v))) },   // vazio = padrão automático
    pctv: { ler: s => lerNum(s) / 100, mostrar: v => (Number(v) ? NFx.format(Math.round(Number(v) * 1e6) / 1e4) : '') },   // 0 = vazio
    num: { ler: lerNum, mostrar: v => (v || v === 0 ? NFx.format(Number(v)) : '') },
    int: { ler: s => Math.round(lerNum(s)), mostrar: v => (v || v === 0 ? String(Math.round(Number(v))) : '') },
    txt: { ler: s => String(s), mostrar: v => (v == null ? '' : String(v)) },
  };

  const pegar = (o, cam) => cam.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  function por(o, cam, v) { const p = cam.split('.'); const u = p.pop(); const alvo = p.reduce((a, k) => a[k], o); alvo[u] = v; }
  // "@catalogo.…" aponta para o cadastro da conta (vale para todos os orçamentos); o resto, para o orçamento aberto
  const raiz = cam => (cam.startsWith('@') ? [S, cam.slice(1)] : [atual(), cam]);
  const ler = cam => { const [o, c] = raiz(cam); return pegar(o, c); };
  const escrever = (cam, v) => { const [o, c] = raiz(cam); por(o, c, v); };

  // ───────────────────────── armazenamento ─────────────────────────
  const Armazem = (function () {
    let modo = 'memoria', usuario = '', admin = false, seq = 0;
    const pend = new Map();
    const naArea = window.parent && window.parent !== window;
    window.addEventListener('message', ev => {
      if (!naArea || ev.source !== window.parent) return;
      const m = ev.data;
      if (!m || m.canal !== 'gcos-area' || m.tipo !== 'resposta') return;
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
        setTimeout(() => { if (pend.has(id)) { pend.delete(id); rej(new Error('Sem resposta')); } }, espera || 25000);
      });
    }
    return {
      async iniciar() {
        if (naArea) { try { const r = await pai('ola', null, 2000); modo = 'area'; usuario = (r && r.usuario) || ''; admin = !!(r && r.admin); return; } catch (e) { /* segue */ } }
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
      get admin() { return modo === 'area' && admin; },
      chamar(tipo, dados) { return pai(tipo, dados, 60000); },
    };
  })();

  // ───────────────────────── estado ─────────────────────────
  const S = { lista: [], antigos: [], catalogo: [], excluidos: {}, atualId: null, aba: 'dados', status: '', statusErro: false, timer: null, calc: null, orc: null, adm: null, admCarregando: false, admErro: '' };
  const atual = () => S.lista.find(o => o.id === S.atualId) || null;

  function recalcular() {
    const d = atual();
    if (!d) { S.orc = S.calc = null; return; }
    S.orc = O.gerar(d);
    S.calc = E.calcular(S.orc);
  }
  const val = nome => (S.calc ? S.calc.valor(nome) : NaN);
  const linhaV = (l, campo) => S.calc.v('l:' + l.id + ':' + campo);

  function mostrarStatus() {
    const el = $('#status');
    if (el) { el.textContent = S.status; el.classList.toggle('erro', !!S.statusErro); }
  }
  function tocar() {
    const d = atual(); if (d) d.atualizadoEm = agora();
    S.status = 'Alterações não gravadas…'; S.statusErro = false; mostrarStatus();
    clearTimeout(S.timer);
    S.timer = setTimeout(gravar, 900);
  }
  // ───────────────────────── cadastro de cargos e salários ─────────────────────────
  const chaveCargo = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function ordenarCatalogo() { S.catalogo.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')); }
  /** Ao gravar: cada cargo preenchido (nome + salário) entra no cadastro ou atualiza o piso. */
  function registrarCargos() {
    const d = atual(); if (!d) return 0;
    let n = 0;
    d.cargos.forEach(c => {
      const nome = String(c.cargo || '').trim();
      if (!nome || !(Number(c.salario) > 0)) return;
      const x = S.catalogo.find(k => chaveCargo(k.nome) === chaveCargo(nome));
      if (!x) { S.catalogo.push({ id: O.uid('k'), nome, piso: Number(c.salario) }); n++; }
      else if (Number(x.piso) !== Number(c.salario)) { x.piso = Number(c.salario); n++; }
    });
    if (n) ordenarCatalogo();
    return n;
  }
  /** Escolheu um cargo do cadastro: aplica o piso no salário da linha. */
  function aplicarPiso(cam, el) {
    const x = S.catalogo.find(k => chaveCargo(k.nome) === chaveCargo(el.value));
    if (!x) return;
    const camSal = cam.replace(/\.cargo$/, '.salario');
    if (Number(ler(camSal)) === Number(x.piso)) return;
    escrever(camSal, Number(x.piso));
    const s = $(`[data-k="${camSal}"]`); if (s) s.value = CAMPO.moeda.mostrar(x.piso);
    atualizarValores(); tocar();
  }

  async function gravar(aviso) {
    clearTimeout(S.timer);
    const novos = aviso ? registrarCargos() : 0;
    try {
      await Armazem.gravar({ versao: 2, app: 'gcos-precificacao', orcamentos: S.lista.concat(S.antigos), catalogo: S.catalogo, excluidos: S.excluidos, atual: S.atualId });
      S.status = Armazem.modo === 'memoria' ? 'Sem armazenamento neste navegador' : 'Gravado às ' + horaBR();
      S.statusErro = Armazem.modo === 'memoria';
      if (aviso) toast(S.statusErro ? 'Atenção: este navegador não guarda os dados.' : 'Orçamento gravado.' + (novos ? ' Cargos e salários atualizados (' + novos + ').' : ''));
    } catch (e) {
      S.status = 'Erro ao gravar: ' + e.message; S.statusErro = true;
      if (aviso) toast('Erro ao gravar: ' + e.message, 4000);
    }
    mostrarStatus();
  }

  // ───────────────────────── campos ─────────────────────────
  // data-k: caminho no orçamento; data-t: tipo (moeda | pct | num | int | txt | sel)
  function campo(cam, tipo, at) {
    const v = ler(cam);
    return h('input', Object.assign({ class: 'in in-' + tipo, dataK: cam, dataT: tipo, value: CAMPO[tipo].mostrar(v), inputmode: tipo === 'txt' ? null : 'decimal', autocomplete: 'off' }, at || {}));
  }
  function escolha(cam, opcoes, at) {
    const v = String(ler(cam));
    return h('select', Object.assign({ class: 'in', dataK: cam, dataT: 'sel' }, at || {}),
      opcoes.map(([valor, rot]) => h('option', { value: valor, selected: String(valor) === v ? 'selected' : null, text: rot })));
  }
  const simNao = (cam, at) => escolha(cam, [['false', 'Não'], ['true', 'Sim']], at);
  const rotulo = (txt, el, extra) => h('label', { class: 'campo' + (extra ? ' ' + extra : '') }, h('span', { class: 'rot', text: txt }), el);

  // ───────────────────────── barra ─────────────────────────
  function barra() {
    const d = atual();
    return h('header', { class: 'barra' },
      h('div', { class: 'marca' }, h('b', { text: 'STARQIA' }), h('i', { text: '.GCOS' }), h('small', { text: 'Precificação' })),
      h('select', { class: 'sel-orc', dataAcao: 'escolher', 'aria-label': 'Orçamento aberto' },
        S.lista.length ? null : h('option', { text: 'Nenhum orçamento' }),
        S.lista.map(o => h('option', { value: o.id, selected: o.id === S.atualId ? 'selected' : null, text: (o.nome || 'Sem nome') + (o.meta && o.meta.cliente ? ' — ' + o.meta.cliente : '') }))),
      h('button', { class: 'bt prim', dataAcao: 'novo', text: '+ Novo' }),
      h('button', { class: 'bt', dataAcao: 'duplicar', disabled: d ? null : 'disabled', text: 'Duplicar' }),
      h('button', { class: 'bt', dataAcao: 'excluir', disabled: d ? null : 'disabled', text: 'Excluir' }),
      h('span', { class: 'status', id: 'status', role: 'status' }));
  }
  function abas() {
    const d = atual();
    const A = (S.lista.length ? [['lista', 'Orçamentos criados (' + S.lista.length + ')']] : [])
      .concat(d ? [['dados', '1 · Dados (I, II, III)'], ['orcamento', '2 · Precificação e Orçamento'], ['parametros', 'Parâmetros']] : [])
      .concat(Armazem.admin ? [['admin', 'Administração']] : []);
    return h('nav', { class: 'abas', role: 'tablist' }, A.map(([id, t]) => h('button', { class: 'aba' + (S.aba === id ? ' on' : '') + (id === 'lista' ? ' aba-lista' : ''), role: 'tab', 'aria-selected': S.aba === id ? 'true' : 'false', dataAba: id, text: t })));
  }

  // ───────────────────────── aba 1: dados ─────────────────────────
  function cabecalho() {
    return h('section', { class: 'cartao' },
      h('h2', { text: 'Identificação' }),
      h('div', { class: 'grade g3' },
        rotulo('Nome do orçamento', campo('nome', 'txt')),
        rotulo('Cliente (identifica o orçamento)', campo('meta.cliente', 'txt', { placeholder: 'Nome do cliente' })),
        rotulo('Empresa proponente', campo('meta.empresa', 'txt')),
        rotulo('Serviço', campo('meta.servico', 'txt', { placeholder: 'Ex.: portaria 24h' })),
        rotulo('Local', campo('meta.local', 'txt')),
        h('div', { class: 'grade g2 sem' },
          rotulo('Data', h('input', { class: 'in', type: 'date', dataK: 'meta.data', dataT: 'txt', value: atual().meta.data || '' })),
          rotulo('Validade (dias)', campo('meta.validadeDias', 'int')))));
  }

  function totalCargo(c) {
    if (!S.orc) return NaN;
    const rem = S.orc.blocos.find(b => b.ref === 'REMUNERACAO');
    return rem.linhas.filter(l => l.cargo === c.id).reduce((s, l) => s + (linhaV(l, 'r') || 0), 0);
  }

  function listaOutros(lista, rotTxt, phNome, rotAdd, comDesc) {
    return h('div', { class: 'outros' + (comDesc ? ' com-desc' : '') },
      h('span', { class: 'rot', text: rotTxt }),
      ler(lista).map((o, j) => h('div', { class: 'linha-mini' },
        campo(lista + '.' + j + '.nome', 'txt', { placeholder: phNome, 'aria-label': 'Nome' }),
        campo(lista + '.' + j + '.valor', 'moeda', { placeholder: 'R$ mensal', 'aria-label': 'Valor mensal' }),
        comDesc ? campo(lista + '.' + j + '.desc', 'moeda', { placeholder: 'Desc. func. R$', 'aria-label': 'Desconto do funcionário (R$ mensal)', title: 'Desconto do funcionário (R$ por mês)' }) : null,
        h('button', { class: 'bt-x', dataAcao: 'rem-item', dataLista: lista, dataI: j, 'aria-label': 'Remover', text: '×' }))),
      h('button', { class: 'bt link', dataAcao: 'add-item', dataLista: lista, text: rotAdd }));
  }

  function parteI() {
    const d = atual();
    return h('section', { class: 'cartao' },
      h('h2', null, 'I — Mão de obra', h('small', { text: 'salários, adicionais e horas extras por cargo' })),
      d.cargos.map((c, i) => {
        const p = 'cargos.' + i;
        return h('div', { class: 'cargo' },
          h('div', { class: 'cargo-topo' },
            h('span', { class: 'num', text: String.fromCharCode(65 + (i % 26)) }),
            h('span', { class: 'tot', dataTotCargo: c.id, text: moeda(totalCargo(c)) + ' / mês' }),
            h('button', { class: 'bt-x', dataAcao: 'rem-cargo', dataI: i, title: 'Remover cargo', 'aria-label': 'Remover cargo', text: '×' })),
          h('div', { class: 'grade g4' },
            rotulo('Cargo', campo(p + '.cargo', 'txt', { placeholder: S.catalogo.length ? 'Escolha da lista ou digite' : 'Ex.: Porteiro', list: 'lista-cargos' })),
            rotulo('Salário bruto (R$)', campo(p + '.salario', 'moeda')),
            rotulo('Quantidade', campo(p + '.qtd', 'num')),
            rotulo('Escala', escolha(p + '.escala', O.ESCALAS.map(e => [e, e]), { dataRedesenha: '1' }))),
          h('div', { class: 'grade g4' },
            rotulo('Adicionais (periculosidade etc.)', simNao(p + '.adic.sim', { dataRedesenha: '1' })),
            c.adic.sim ? rotulo('Percentual (%)', campo(p + '.adic.pct', 'pct')) : h('span'),
            rotulo('Adicional noturno', simNao(p + '.an.sim', { dataRedesenha: '1' })),
            c.an.sim ? h('div', { class: 'grade g2 sem' }, rotulo('Adicional (%)', campo(p + '.an.pct', 'pct')), rotulo('Horas por noite', campo(p + '.an.horas', 'num'))) : h('span')),
          h('div', { class: 'grade g4' },
            rotulo('Hora extra', simNao(p + '.he.sim', { dataRedesenha: '1' })),
            c.he.sim ? h('div', { class: 'grade g2 sem' }, rotulo('Adicional (%)', campo(p + '.he.pct', 'pct')), rotulo('Horas/mês', campo(p + '.he.horas', 'num'))) : h('span'),
            rotulo('HE 50% intrajornada (h/mês)', campo(p + '.intra.horas', 'numv', { placeholder: 'padrão: ' + numBR(1 * (Number(d.params['dias_' + c.escala.replace('x', '_')]) || 0)) + ' h' })),
            h('span')),
          h('p', { class: 'dica obs-cargo', text: 'Adicional noturno: (salário + adicional) ÷ jornada × % × horas por noite × noites da escala no mês (ex.: 8 h × 16 noites na 12x36), com linha de DSR (÷ dias úteis × domingos e feriados, em Parâmetros). '
            + 'HE intrajornada: 50% sobre o valor-hora; em branco usa o padrão de 1 hora por dia trabalhado (plantão) na escala — ex.: 16 h na 12x36; digite 0 se o intervalo for concedido.' }),
          listaOutros(p + '.outros', 'Outros adicionais (valor mensal por funcionário)', 'Nome (ex.: Gratificação)', '+ outro adicional'));
      }),
      h('datalist', { id: 'lista-cargos' }, S.catalogo.map(k => h('option', { value: k.nome, label: moeda(Number(k.piso)) }))),
      h('button', { class: 'bt', dataAcao: 'add-cargo', text: '+ Adicionar cargo' }));
  }

  function parteII() {
    const p = atual().params, b = atual().beneficios;
    const dias = O.ESCALAS.map(e => e + ' = ' + numBR(p['dias_' + e.replace('x', '_')]) + ' dias').join(' · ');
    return h('section', { class: 'cartao' },
      h('h2', null, 'II — Benefícios', h('small', { text: 'valores mensais por funcionário' })),
      h('div', { class: 'grade g3' },
        rotulo('Vale-transporte: valor de 1 passagem (R$)', campo('beneficios.vt', 'moeda')),
        rotulo('Desconto do empregado (% do salário)', campo('beneficios.vt_desc_pct', 'pct')),
        h('div', { class: 'campo' }, h('span', { class: 'rot', text: 'Desconto no VT' }), h('b', { class: 'valor-fixo', dataVal: 'desc_vt', text: moeda(val('desc_vt')) })),
        rotulo('Auxílio-alimentação: valor diário (R$)', campo('beneficios.va', 'moeda')),
        rotulo('Desconto do empregado na alimentação', escolha('beneficios.va_desc_tipo', [['pct', '% do auxílio'], ['dia', 'R$ por dia']], { dataRedesenha: '1' })),
        b.va_desc_tipo === 'dia' ? rotulo('Desconto por dia (R$)', campo('beneficios.va_desc', 'moeda')) : rotulo('Desconto (% do auxílio)', campo('beneficios.va_desc', 'pct'))),
      h('div', { class: 'grade g3 sep' },
        rotulo('Cesta básica (mensal)', campo('beneficios.cesta', 'moeda')),
        rotulo('Seguro de vida (mensal)', campo('beneficios.seguro', 'moeda')),
        rotulo('Plano de saúde (mensal)', campo('beneficios.plano', 'moeda')),
        rotulo('AGF / benefício sindical (mensal)', campo('beneficios.agf', 'moeda')),
        rotulo('PPR — valor do ano (dividido por 12)', campo('beneficios.ppr', 'moeda'))),
      h('p', { class: 'dica', text: 'Vale-transporte = passagem × 2 (ida e volta) × dias da escala. Auxílio-alimentação = valor diário × dias da escala. Dias no mês de 31 dias: ' + dias + '. O desconto do VT é calculado por cargo e não passa do valor do VT de cada funcionário.' }),
      listaOutros('beneficios.outros', 'Outros benefícios (valor mensal por funcionário; desconto do funcionário em R$, se houver)', 'Nome (ex.: Assistência odontológica)', '+ outro benefício', true),
      h('div', { class: 'subtotal' }, 'Total de benefícios: ', h('b', { dataVal: 'BENEFICIOS', text: moeda(val('BENEFICIOS')) })));
  }

  const totInsumo = x => (Number(x.qtd) || 0) * (Number(x.valor) || 0) / (x.per === 'anual' ? 12 : 1);
  function parteIII() {
    const d = atual();
    const usados = new Set(d.insumos.map(x => String(x.item).trim().toLowerCase()));
    return h('section', { class: 'cartao' },
      h('h2', null, 'III — Insumos', h('small', { text: 'uniformes, EPI, equipamentos e materiais' })),
      d.insumos.length ? h('div', { class: 'tab-ins' },
        h('div', { class: 'ins ins-cab' }, h('span', { text: 'Item' }), h('span', { text: 'Qtde.' }), h('span', { text: 'Valor unit. (R$)' }), h('span', { text: 'Período' }), h('span', { text: 'Mensal' }), h('span')),
        d.insumos.map((x, j) => {
          const p = 'insumos.' + j;
          return h('div', { class: 'ins' },
            campo(p + '.item', 'txt', { list: 'sug-insumos', placeholder: 'Item', 'aria-label': 'Item' }),
            campo(p + '.qtd', 'num', { 'aria-label': 'Quantidade' }),
            campo(p + '.valor', 'moeda', { 'aria-label': 'Valor unitário' }),
            escolha(p + '.per', [['mensal', 'Mensal'], ['anual', 'Anual (÷ 12)']], { 'aria-label': 'Período' }),
            h('span', { class: 'ins-tot', dataTotIns: j, text: moeda(totInsumo(x)) }),
            h('button', { class: 'bt-x', dataAcao: 'rem-item', dataLista: 'insumos', dataI: j, 'aria-label': 'Remover insumo', text: '×' }));
        })) : h('p', { class: 'dica', text: 'Nenhum insumo. Clique nos itens abaixo para adicionar.' }),
      h('datalist', { id: 'sug-insumos' }, O.SUGESTOES_INSUMOS.map(s => h('option', { value: s.item }))),
      h('div', { class: 'chips' },
        h('span', { class: 'rot', text: 'Adicionar:' }),
        O.SUGESTOES_INSUMOS.filter(s => !usados.has(s.item.toLowerCase())).map(s => h('button', { class: 'chip', dataAcao: 'add-insumo', dataItem: s.item, dataPer: s.per, text: '+ ' + s.item })),
        h('button', { class: 'chip', dataAcao: 'add-insumo', dataItem: '', dataPer: 'mensal', text: '+ Outro item' })),
      h('div', { class: 'subtotal' }, 'Total de insumos: ', h('b', { dataVal: 'INSUMOS', text: moeda(val('INSUMOS')) })));
  }

  function lado() {
    return h('aside', { class: 'lado' },
      h('div', { class: 'res' },
        h('span', { class: 'rot', text: 'Valor mensal da nota' }),
        h('strong', { dataVal: 'total_nota', text: moeda(val('total_nota')) }),
        h('dl', null,
          h('dt', { text: 'Regime' }), h('dd', { text: O.REGIMES[atual().regime] }),
          h('dt', { text: 'Mão de obra' }), h('dd', { dataVal: 'REMUNERACAO', text: moeda(val('REMUNERACAO')) }),
          h('dt', { text: 'Benefícios' }), h('dd', { dataVal: 'BENEFICIOS', text: moeda(val('BENEFICIOS')) }),
          h('dt', { text: 'Insumos' }), h('dd', { dataVal: 'INSUMOS', text: moeda(val('INSUMOS')) }),
          h('dt', { text: 'Encargos' }), h('dd', { dataVal: 'ENCARGOS', text: moeda(val('ENCARGOS')) }),
          h('dt', { text: 'Funcionários' }), h('dd', { dataVal: 'funcionarios', dataFmt: 'num', text: numBR(val('funcionarios')) }))),
      h('button', { class: 'bt prim largo', dataAcao: 'gravar', text: 'Gravar' }),
      h('button', { class: 'bt largo', dataAba: 'orcamento', text: 'Ver precificação →' }));
  }

  // Margem de lucro e alíquota do DAS: preenchidas na aba 1 (saem de Parâmetros)
  const NA_ABA_1 = ['pct_lucro', 'aliquota_informada', 'irpj_adicional_sim', 'das_informada', 'rbt12', 'anexo'];
  function opcaoDas(valor, titulo, ...campos) {
    const marcado = Number(atual().params.das_informada) === valor;
    return h('div', { class: 'opc-das' + (marcado ? ' on' : '') },
      h('label', { class: 'opc-tit' },
        h('input', { type: 'radio', name: 'das-modo', value: String(valor), checked: marcado ? 'checked' : null, dataK: 'params.das_informada', dataT: 'sel', dataNum: '1', dataRedesenha: '1' }),
        h('b', { text: titulo })),
      marcado ? h('div', { class: 'grade g2 sem' }, campos) : h('p', { class: 'dica', text: 'Marque esta opção para usar.' }));
  }
  function precoTributo() {
    const d = atual(), simples = d.regime === 'simples';
    return h('section', { class: 'cartao' },
      h('h2', null, 'Regime, margem e tributo', h('small', { text: 'define quais impostos entram no preço' })),
      h('div', { class: 'grade g3' },
        rotulo('Regime tributário da empresa prestadora', h('select', { class: 'in in-regime', dataAcao: 'regime' }, Object.entries(O.REGIMES).map(([k, t]) => h('option', { value: k, selected: d.regime === k ? 'selected' : null, text: t })))),
        rotulo('Margem de lucro (%)', campo('params.pct_lucro', 'pct')),
        d.regime === 'presumido' ? rotulo('A empresa paga adicional de IRPJ?', escolha('params.irpj_adicional_sim', [['1', 'Sim'], ['0', 'Não']], { dataNum: '1' })) : null,
        h('div', { class: 'campo' }, h('span', { class: 'rot', text: 'Lucro no mês' }), h('b', { class: 'valor-fixo', dataVal: 'lucro', text: moeda(val('lucro')) }))),
      simples ? h('div', { class: 'das' },
        h('h3', { text: 'Alíquota do DAS — escolha uma das duas opções' }),
        h('div', { class: 'opcoes-das' },
          opcaoDas(1, 'Informar a alíquota (manual)',
            rotulo('Alíquota efetiva do DAS (%)', campo('params.aliquota_informada', 'pctv', { placeholder: 'ex.: 11,5' })),
            h('p', { class: 'dica', text: 'Use a alíquota efetiva do último PGDAS-D.' })),
          h('span', { class: 'ou', text: 'OU' }),
          opcaoDas(0, 'Calcular pela receita bruta anual',
            rotulo('Receita bruta dos últimos 12 meses (R$)', campo('params.rbt12', 'moeda')),
            rotulo('Anexo do Simples', escolha('params.anexo', [['3', 'Anexo III'], ['4', 'Anexo IV']], { dataNum: '1' })))),
        h('p', { class: 'das-usada' }, 'Alíquota do DAS usada no preço: ', h('b', { dataVal: 'aliquota_simples', dataFmt: 'pct', text: pct2(val('aliquota_simples')) }),
          Number(d.params.das_informada) === 1 ? h('span', { class: 'aviso', hidden: Number(d.params.aliquota_informada) > 0 ? 'hidden' : null, text: ' — informe a alíquota' }) : null)) : null,
      h('p', { class: 'dica', text: 'Margem sobre o custo direto e os custos indiretos.' + (d.regime === 'presumido' ? ' Adicional de IRPJ: 10% sobre o lucro presumido da empresa que passa de R$ 20 mil por mês (soma de todos os contratos); Sim = 3,2% sobre o faturamento.' : '') + (simples ? '' : ' Os demais tributos do regime normal ficam em Parâmetros.') }));
  }

  function abaDados() {
    return h('div', { class: 'grade-pag' },
      h('div', { class: 'col' }, cabecalho(), parteI(), parteII(), parteIII(), precoTributo(),
        h('div', { class: 'acoes-fim' },
          h('button', { class: 'bt prim', dataAcao: 'gravar', text: 'Gravar' }),
          h('button', { class: 'bt', dataAba: 'orcamento', text: 'Ver precificação e orçamento →' }))),
      lado());
  }

  // Atualiza totais sem redesenhar (mantém o foco no campo)
  function atualizarValores() {
    recalcular();
    $$('[data-val]').forEach(el => { const v = val(el.dataset.val); el.textContent = el.dataset.fmt === 'num' ? numBR(v) : el.dataset.fmt === 'pct' ? pct2(v) : moeda(v); });
    const d = atual(); if (!d) return;
    d.cargos.forEach(c => { const el = $(`[data-tot-cargo="${c.id}"]`); if (el) el.textContent = moeda(totalCargo(c)) + ' / mês'; });
    d.insumos.forEach((x, j) => { const el = $(`[data-tot-ins="${j}"]`); if (el) el.textContent = moeda(totInsumo(x)); });
    const av = $('.aviso'); if (av) av.hidden = Number(d.params.aliquota_informada) > 0;
    const enc = $('#enc-pct'); if (enc) enc.textContent = pct2(val('ENCARGOS') / val('REMUNERACAO'));
  }

  // ───────────────────────── aba 2: precificação e orçamento ─────────────────────────
  function quadro() {
    const d = atual(), o = S.orc, c = S.calc;
    const bloco = ref => o.blocos.find(b => b.ref === ref);
    const linhas = [];
    const sec = (titulo, total) => linhas.push({ t: 'sec', titulo, total });
    const lin = (l, pularZero) => {
      const r = linhaV(l, 'r');
      if (pularZero && !(Math.abs(r) > 0.004)) return;
      const q = linhaV(l, 'qtd'), v = linhaV(l, 'valor');
      linhas.push({ t: 'lin', cod: l.cod, desc: l.desc, q: l.qtd === '' ? '' : numBR(q), u: l.valor === '' ? '' : l.fmtValor === 'pct' ? pct2(v) : moeda(v), r: moeda(r) });
    };
    const todo = (ref, titulo, pular) => { sec(titulo, c.valor(ref)); bloco(ref).linhas.forEach(l => lin(l, pular)); };
    todo('REMUNERACAO', 'I — Mão de obra', false);
    todo('BENEFICIOS', 'II — Benefícios', true);
    todo('INSUMOS', 'III — Insumos', true);
    todo('ENCARGOS', 'IV — Encargos sociais e trabalhistas (' + pct2(c.valor('ENCARGOS') / c.valor('REMUNERACAO')) + ' da mão de obra)', false);
    todo('INDIRETOS', 'V — Custos indiretos e lucro', true);
    sec('VI — Tributos', c.valor('TRIB_DENTRO') + c.valor('TRIB_FORA'));
    bloco('TRIB_DENTRO').linhas.forEach(l => lin(l, true));
    bloco('TRIB_FORA').linhas.forEach(l => lin(l, true));

    const ret = bloco('RETENCOES').linhas.filter(l => Math.abs(linhaV(l, 'r')) > 0.004);
    const func = c.valor('funcionarios');
    const cab = [
      ['Cliente', d.meta.cliente], ['Serviço', d.meta.servico], ['Local', d.meta.local],
      ['Data', dataBR(d.meta.data)], ['Validade', d.meta.validadeDias ? d.meta.validadeDias + ' dias' : ''], ['Proponente', d.meta.empresa],
    ].filter(([, v]) => v);
    const rodape = (txt, v) => h('tr', { class: 'apos' }, h('td', { colspan: '4', text: txt }), h('td', { class: 'n', text: v }));

    return h('article', { class: 'folha', id: 'folha' },
      h('header', { class: 'folha-cab' },
        h('h1', { text: 'Planilha de custos e formação de preço' }),
        cab.length ? h('dl', { class: 'folha-meta' }, cab.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v })))) : null),
      h('table', { class: 'qd' },
        h('thead', null, h('tr', null, h('th', { text: 'Cód.' }), h('th', { text: 'Descrição' }), h('th', { class: 'n', text: 'Qtde.' }), h('th', { class: 'n', text: 'Unit. / %' }), h('th', { class: 'n', text: 'Total mensal' }))),
        h('tbody', null, linhas.map(x => x.t === 'sec'
          ? h('tr', { class: 'sec' }, h('td', { colspan: '4', text: x.titulo }), h('td', { class: 'n', text: moeda(x.total) }))
          : h('tr', null, h('td', { class: 'cod', text: x.cod }), h('td', { text: x.desc }), h('td', { class: 'n', text: x.q }), h('td', { class: 'n', text: x.u }), h('td', { class: 'n', text: x.r })))),
        h('tfoot', null,
          h('tr', { class: 'fim' }, h('td', { colspan: '4', text: 'VALOR TOTAL MENSAL DA NOTA' }), h('td', { class: 'n', text: moeda(c.valor('total_nota')) })),
          rodape('Valor anual (12 meses)', moeda(c.valor('valor_anual'))),
          func > 0 ? rodape('Valor por funcionário (' + numBR(func) + ' funcionários)', moeda(c.valor('total_nota') / func)) : null,
          ret.length ? rodape('Retenções na fonte: ' + ret.map(l => l.desc + ' ' + pct2(linhaV(l, 'valor'))).join(' · '), '−' + moeda(c.valor('RETENCOES'))) : null,
          ret.length ? rodape('Valor líquido a receber', moeda(c.valor('valor_liquido'))) : null)),
      d.meta.observacoes ? h('p', { class: 'obs', text: d.meta.observacoes }) : null,
      h('p', { class: 'nota', text: O.REGIMES[d.regime] + ' · faturamento em ' + d.params.ano + '. Encargos calculados sobre a mão de obra; tributos sobre o valor dos serviços.' }));
  }

  function abaOrcamento() {
    const d = atual();
    return h('div', { class: 'pag-orc' },
      h('div', { class: 'acoes-orc' },
        h('button', { class: 'bt prim', dataAcao: 'excel', text: 'Exportar Excel' }),
        h('button', { class: 'bt', dataAcao: 'imprimir', text: 'Imprimir / PDF' }),
        h('label', { class: 'obs-campo' }, h('span', { class: 'rot', text: 'Observações da proposta' }),
          h('textarea', { class: 'in', dataK: 'meta.observacoes', dataT: 'txt', rows: '2', text: d.meta.observacoes || '' }))),
      quadro());
  }

  // ───────────────────────── parâmetros ─────────────────────────
  function abaParametros() {
    const d = atual();
    const grupos = [];
    O.PARAMS.filter(p => O.doRegime(p, d.regime) && !p.calc && !NA_ABA_1.includes(p.nome)).forEach(p => {
      let g = grupos.find(x => x.g === p.g);
      if (!g) grupos.push(g = { g: p.g, itens: [] });
      g.itens.push(p);
    });
    const jornadas = [192, 210, 220];
    const jOutro = !jornadas.includes(Number(d.params.jornada));
    const campoParam = p => {
      if (p.tipo === 'jornada') {
        return h('div', { class: 'grade g2 sem' },
          h('select', { class: 'in', dataAcao: 'jornada', 'aria-label': p.desc },
            jornadas.map(j => h('option', { value: j, selected: !jOutro && Number(d.params.jornada) === j ? 'selected' : null, text: j + ' horas' })),
            h('option', { value: 'outro', selected: jOutro ? 'selected' : null, text: 'Outro (informar)' })),
          jOutro ? campo('params.jornada', 'num', { 'aria-label': 'Jornada em horas' }) : h('span'));
      }
      const tipo = p.tipo === 'pct' ? 'pct' : p.tipo === 'moeda' ? 'moeda' : p.tipo === 'int' ? 'int' : 'num';
      return h('div', { class: 'com-un' }, campo('params.' + p.nome, tipo, { 'aria-label': p.desc }), h('span', { class: 'un', text: tipo === 'pct' ? '%' : tipo === 'moeda' ? 'R$' : '' }));
    };
    return h('div', { class: 'col-par' },
      h('section', { class: 'cartao' },
        h('h2', null, 'Parâmetros', h('small', { text: 'não aparecem no orçamento final' })),
        h('div', { class: 'grade g3' },
          h('div', { class: 'campo' }, h('span', { class: 'rot', text: 'Regime tributário' }), h('b', { class: 'valor-fixo', text: O.REGIMES[d.regime] }), h('small', { class: 'p-nota', text: 'Troque na aba 1, quadro "Regime, margem e tributo".' })),
          h('div', { class: 'campo' }, h('span', { class: 'rot', text: 'Encargos totais sobre a mão de obra' }), h('b', { class: 'valor-fixo', id: 'enc-pct', text: pct2(val('ENCARGOS') / val('REMUNERACAO')) })),
          h('div', { class: 'campo' }, h('span', { class: 'rot', text: ' ' }), h('button', { class: 'bt', dataAcao: 'padroes', text: 'Restaurar valores padrão' })))),
      h('section', { class: 'cartao' },
        h('h3', { text: 'Cargos e salários' }),
        h('p', { class: 'dica', text: 'Pisos usados na lista suspensa do campo Cargo (Parte I), em todos os orçamentos. Ao clicar em Gravar, os cargos do orçamento entram aqui ou atualizam o piso.' }),
        S.catalogo.length ? h('div', { class: 'tab-cat' },
          h('div', { class: 'cat cat-cab' }, h('span', { text: 'Cargo' }), h('span', { text: 'Piso salarial (R$)' }), h('span')),
          S.catalogo.map((k, j) => h('div', { class: 'cat' },
            campo('@catalogo.' + j + '.nome', 'txt', { 'aria-label': 'Cargo' }),
            campo('@catalogo.' + j + '.piso', 'moeda', { 'aria-label': 'Piso salarial' }),
            h('button', { class: 'bt-x', dataAcao: 'rem-item', dataLista: '@catalogo', dataI: j, 'aria-label': 'Remover cargo do cadastro', text: '×' })))) : null,
        h('button', { class: 'bt link', dataAcao: 'add-item', dataLista: '@catalogo', text: '+ cargo' })),
      grupos.map(g => h('section', { class: 'cartao' },
        h('h3', { text: g.g }),
        g.g === 'Simples Nacional' ? h('p', { class: 'dica', text: 'Alíquota do DAS usada no preço: ' + pct(val('aliquota_simples')) + '.' }) : null,
        h('div', { class: 'params' }, g.itens.map(p => h('div', { class: 'param' },
          h('div', null, h('span', { class: 'p-desc', text: p.desc }), p.nota ? h('small', { class: 'p-nota', text: p.nota }) : null),
          campoParam(p)))))));
  }

  // ───────────────────────── orçamentos criados ─────────────────────────
  const cacheResumo = new Map();
  function resumoDe(o) {
    const k = o.id + '|' + o.atualizadoEm;
    if (!cacheResumo.has(k)) {
      let r = { total: NaN, func: NaN };
      try { const c = E.calcular(O.gerar(o)); r = { total: c.valor('total_nota'), func: c.valor('funcionarios') }; } catch (e) { /* mostra — */ }
      cacheResumo.set(k, r);
    }
    return cacheResumo.get(k);
  }
  const semAcento = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function abaLista() {
    const itens = S.lista.slice().sort((a, b) => {
      const ca = semAcento(a.meta.cliente), cb = semAcento(b.meta.cliente);
      if (!ca !== !cb) return ca ? -1 : 1;                       // sem cliente vai para o fim
      return ca.localeCompare(cb, 'pt-BR') || String(b.atualizadoEm).localeCompare(String(a.atualizadoEm));
    });
    const semCliente = itens.filter(o => !String(o.meta.cliente || '').trim()).length;
    return h('div', { class: 'pag-lista' },
      h('div', { class: 'lista-topo' },
        h('h2', null, 'Orçamentos criados', h('small', { text: itens.length + (itens.length === 1 ? ' orçamento' : ' orçamentos') + ', por cliente' })),
        h('input', { class: 'in busca', type: 'search', dataAcao: 'busca', placeholder: 'Buscar por cliente, orçamento ou serviço', 'aria-label': 'Buscar orçamento' }),
        h('button', { class: 'bt prim', dataAcao: 'novo', text: '+ Novo orçamento' })),
      semCliente ? h('p', { class: 'dica aviso-cli', text: semCliente + (semCliente === 1 ? ' orçamento está' : ' orçamentos estão') + ' sem o nome do cliente. Abra e preencha "Cliente" na aba 1 para identificá-lo.' }) : null,
      h('div', { class: 'tab-lista', role: 'table' },
        h('div', { class: 'lin lin-cab', role: 'row' }, ['Cliente', 'Orçamento / serviço', 'Regime', 'Func.', 'Valor mensal', 'Alterado em', ''].map(t => h('span', { role: 'columnheader', text: t }))),
        itens.map(o => {
          const r = resumoDe(o), cli = String(o.meta.cliente || '').trim();
          return h('div', { class: 'lin' + (o.id === S.atualId ? ' atual' : ''), role: 'row', dataBusca: semAcento([cli, o.nome, o.meta.servico, o.meta.local].join(' ')) },
            h('button', { class: 'cli', dataAcao: 'abrir', dataId: o.id, title: 'Abrir' }, cli ? h('b', { text: cli }) : h('i', { text: 'Cliente não informado' })),
            h('span', { class: 'orc' }, h('span', { text: o.nome || 'Sem nome' }), o.meta.servico ? h('small', { text: o.meta.servico }) : null,
              o.recebido ? h('small', { class: 'recebido', text: 'Recebido da STARQIA em ' + dataHoraBR(o.recebido.em) }) : null),
            h('span', { class: 'reg', text: O.REGIMES[o.regime] || '' }),
            h('span', { class: 'n', text: numBR(r.func) }),
            h('span', { class: 'n val', text: moeda(r.total) }),
            h('span', { class: 'dt', text: dataHoraBR(o.atualizadoEm) }),
            h('span', { class: 'acoes' },
              h('button', { class: 'bt prim', dataAcao: 'abrir', dataId: o.id, text: 'Abrir' }),
              h('button', { class: 'bt', dataAcao: 'duplicar', dataId: o.id, text: 'Duplicar' }),
              Armazem.admin ? h('button', { class: 'bt', dataAcao: 'enviar', dataId: o.id, title: 'Enviar uma cópia para o e-mail de um cliente', text: 'Enviar' }) : null,
              h('button', { class: 'bt-x', dataAcao: 'excluir', dataId: o.id, title: 'Excluir', 'aria-label': 'Excluir ' + (cli || o.nome || 'orçamento'), text: '×' })));
        })));
  }

  // ───────────────────────── administração ─────────────────────────
  const ACOES = { acesso: 'Entrou no sistema', gravou: 'Gravou', excluiu: 'Excluiu', recebeu: 'Recebeu da STARQIA', enviou: 'Enviou' };
  async function carregarAdmin() {
    S.admCarregando = true; S.admErro = ''; render();
    try { S.adm = await Armazem.chamar('admin-contas'); }
    catch (e) { S.admErro = e.message; }
    S.admCarregando = false;
    if (S.aba === 'admin') render();
  }
  function abaAdmin() {
    if (!S.adm && !S.admCarregando && !S.admErro) { setTimeout(carregarAdmin, 0); }
    const topo = h('div', { class: 'lista-topo' },
      h('h2', null, 'Administração', h('small', { text: 'acessos, orçamentos e envios de todas as contas' })),
      h('button', { class: 'bt', dataAcao: 'admin-atualizar', disabled: S.admCarregando ? 'disabled' : null, text: S.admCarregando ? 'Carregando…' : 'Atualizar' }));
    if (S.admErro) return h('div', { class: 'pag-lista' }, topo, h('p', { class: 'dica aviso-cli', text: 'Não foi possível carregar: ' + S.admErro }));
    if (!S.adm) return h('div', { class: 'pag-lista' }, topo, h('p', { class: 'dica', text: 'Carregando as contas…' }));
    const contas = S.adm.contas.slice().sort((a, b) => String(b.ultimoLogin || b.atualizadoEm || '').localeCompare(String(a.ultimoLogin || a.atualizadoEm || '')));
    const ultimoAcesso = c => { const a = (c.atividade || []).find(x => x.acao === 'acesso'); return (a && a.quando) || c.ultimoLogin || null; };
    return h('div', { class: 'pag-lista adm' }, topo,
      h('p', { class: 'dica', text: 'Para ajudar um cliente: "Copiar para minha conta" traz o orçamento dele para você; ajuste e use "Enviar" em Orçamentos criados para devolver. O cliente recebe a cópia na próxima vez que entrar.' }),
      S.adm.pendentes.length ? h('section', { class: 'cartao' },
        h('h3', { text: 'Enviados aguardando o cliente entrar (' + S.adm.pendentes.length + ')' }),
        S.adm.pendentes.map(p => h('p', { class: 'adm-lin', text: dataHoraBR(p.quando) + ' — ' + (p.nome || 'Orçamento') + ' → ' + p.para }))) : null,
      contas.map(c => h('details', { class: 'cartao adm-conta' },
        h('summary', null,
          h('b', { text: c.email || c.uid }),
          h('span', { text: c.orcamentos.length + (c.orcamentos.length === 1 ? ' orçamento' : ' orçamentos') }),
          h('span', { text: 'Último acesso: ' + (dataHoraBR(ultimoAcesso(c)) || '—') }),
          h('span', { text: 'Última gravação: ' + (dataHoraBR(c.atualizadoEm) || '—') })),
        h('h4', { text: 'Orçamentos' }),
        c.orcamentos.length ? h('div', { class: 'tab-lista' },
          c.orcamentos.slice().sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm))).map((o0, j) => {
            let o = o0, r = { total: NaN, func: NaN };
            try { o = O.normalizar(clone(o0)); r = resumoDe(o); } catch (e) { /* mostra — */ }
            return h('div', { class: 'lin' },
              h('span', { class: 'cli' }, h('b', { text: (o.meta && o.meta.cliente) || 'Cliente não informado' })),
              h('span', { class: 'orc' }, h('span', { text: o.nome || 'Sem nome' }), o.meta && o.meta.servico ? h('small', { text: o.meta.servico }) : null),
              h('span', { class: 'reg', text: O.REGIMES[o.regime] || '' }),
              h('span', { class: 'n', text: numBR(r.func) }),
              h('span', { class: 'n val', text: moeda(r.total) }),
              h('span', { class: 'dt', text: dataHoraBR(o.atualizadoEm) }),
              h('span', { class: 'acoes' }, h('button', { class: 'bt', dataAcao: 'admin-copiar', dataUid: c.uid, dataId: o0.id, text: 'Copiar para minha conta' })));
          })) : h('p', { class: 'dica', text: 'Nenhum orçamento gravado.' }),
        h('h4', { text: 'Atividade recente' }),
        (c.atividade || []).length ? h('div', { class: 'adm-ativ' }, c.atividade.map(a => h('p', { class: 'adm-lin' },
          h('span', { class: 'dt', text: dataHoraBR(a.quando) }), ' ', h('b', { text: ACOES[a.acao] || a.acao }), a.acao === 'acesso' ? null : ' ' + (a.detalhe || ''))))
          : h('p', { class: 'dica', text: 'Sem registros ainda (o registro começou em 16/12/2026).' }))));
  }

  // ───────────────────────── novo ─────────────────────────
  function abaNovo() {
    return h('div', { class: 'novo' },
      h('h2', { text: 'Novo orçamento' }),
      h('p', { text: MODELOS.length ? 'Comece por um modelo pronto ou em branco, escolhendo o regime tributário da empresa que vai prestar o serviço.' : 'Escolha o regime tributário da empresa que vai prestar o serviço. Dá para trocar depois em Parâmetros.' }),
      MODELOS.length ? h('div', { class: 'prontos' },
        h('h3', { text: 'Modelos prontos (já preenchidos)' }),
        h('div', { class: 'modelos' }, MODELOS.map((m, i) => h('button', { class: 'modelo pronto', dataAcao: 'criar-modelo', dataI: i },
          h('b', { text: m.nome }),
          h('span', { text: (m.descricao ? m.descricao + ' ' : '') + O.REGIMES[m.regime] + '.' }))))) : null,
      MODELOS.length ? h('h3', { text: 'Ou comece em branco' }) : null,
      h('div', { class: 'modelos' },
        h('button', { class: 'modelo', dataAcao: 'criar', dataRegime: 'simples' }, h('b', { text: 'Simples Nacional' }), h('span', { text: 'Anexo IV: INSS patronal fora do DAS; DAS pela receita dos últimos 12 meses ou alíquota informada.' })),
        h('button', { class: 'modelo', dataAcao: 'criar', dataRegime: 'presumido' }, h('b', { text: 'Regime normal' }), h('span', { text: 'Lucro Presumido (ou Real em Parâmetros): PIS/COFINS, IRPJ, CSLL, ISS e CBS/IBS da Reforma Tributária.' }))),
      S.lista.length ? h('button', { class: 'bt link', dataAba: 'dados', text: '← Voltar ao orçamento aberto' }) : null);
  }

  // ───────────────────────── desenho ─────────────────────────
  function render() {
    const app = $('#app');
    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    recalcular();
    if (!atual() && S.aba !== 'novo' && S.aba !== 'lista' && S.aba !== 'admin') S.aba = 'novo';
    if (S.aba === 'lista' && !S.lista.length) S.aba = 'novo';
    if (S.aba === 'admin' && !Armazem.admin) S.aba = S.lista.length ? 'lista' : 'novo';
    const corpo = S.aba === 'admin' ? abaAdmin() : S.aba === 'lista' ? abaLista() : S.aba === 'novo' ? abaNovo() : S.aba === 'orcamento' ? abaOrcamento() : S.aba === 'parametros' ? abaParametros() : abaDados();
    app.replaceChildren(barra(), abas(), h('main', { class: 'corpo' + (S.aba === 'orcamento' ? ' corpo-orc' : '') }, corpo));
    mostrarStatus();
    if (foco) { const el = $(`[data-k="${foco}"]`); if (el) el.focus(); }
  }

  // ───────────────────────── eventos ─────────────────────────
  function aoDigitar(ev) {
    const el = ev.target;
    const cam = el.dataset && el.dataset.k;
    if (el.dataset && el.dataset.acao === 'busca') {
      const t = semAcento(el.value).trim();
      $$('.tab-lista .lin:not(.lin-cab)').forEach(l => { l.hidden = !!t && !l.dataset.busca.includes(t); });
      return;
    }
    if (cam === 'meta.cliente') el.classList.remove('falta');
    if (!cam || !atual() || el.dataset.t === 'sel') return;
    escrever(cam, CAMPO[el.dataset.t] ? CAMPO[el.dataset.t].ler(el.value) : el.value);
    if (/^cargos\.\d+\.cargo$/.test(cam) && (!ev.inputType || ev.inputType === 'insertReplacementText')) aplicarPiso(cam, el);
    if (cam === 'nome' || cam === 'meta.cliente') {
      const op = $('.sel-orc option:checked'); const d = atual();
      if (op) op.textContent = (d.nome || 'Sem nome') + (d.meta.cliente ? ' — ' + d.meta.cliente : '');
    }
    atualizarValores();
    tocar();
  }
  function aoMudar(ev) {
    const el = ev.target;
    const cam = el.dataset && el.dataset.k;
    if (cam && el.dataset.t === 'sel') {
      escrever(cam, el.dataset.num ? Number(el.value) : el.value === 'true' ? true : el.value === 'false' ? false : el.value);
      tocar();
      if (el.dataset.redesenha) render(); else atualizarValores();
      return;
    }
    if (cam && CAMPO[el.dataset.t] && el.dataset.t !== 'txt') { el.value = CAMPO[el.dataset.t].mostrar(ler(cam)); return; }
    if (cam && /^cargos\.\d+\.cargo$/.test(cam)) { aplicarPiso(cam, el); return; }
    if (cam && cam.startsWith('@catalogo')) { ordenarCatalogo(); render(); return; }
    const acao = el.dataset && el.dataset.acao;
    if (acao === 'escolher') { S.atualId = el.value; if (S.aba === 'novo') S.aba = 'dados'; tocar(); render(); }
    else if (acao === 'regime') {
      const d = atual(), antes = O.paramsPadrao(d.regime), depois = O.paramsPadrao(el.value);
      Object.keys(depois).forEach(k => { if (!(k in d.params) || d.params[k] === antes[k]) d.params[k] = depois[k]; });
      d.regime = el.value; tocar(); render();
    } else if (acao === 'jornada') {
      atual().params.jornada = el.value === 'outro' ? 0 : Number(el.value);
      tocar(); render();
      if (el.value === 'outro') { const j = $('[data-k="params.jornada"]'); if (j) j.focus(); }
    }
  }

  function aoClicar(ev) {
    const el = ev.target.closest('[data-acao],[data-aba]');
    if (!el || el.tagName === 'SELECT') return;
    if (el.dataset.aba && !el.dataset.acao) { S.aba = el.dataset.aba; render(); window.scrollTo(0, 0); return; }
    const d = atual();
    const a = el.dataset.acao;
    if (a === 'novo') { S.aba = 'novo'; render(); }
    else if (a === 'criar') {
      const o = O.novo(el.dataset.regime);
      S.lista.push(o); S.atualId = o.id; S.aba = 'dados'; tocar(); render();
      const p = $('[data-k="nome"]'); if (p) { p.focus(); p.select(); }
    } else if (a === 'criar-modelo') {
      const m = clone(MODELOS[+el.dataset.i]);
      delete m.descricao;
      m.id = O.uid('o'); m.criadoEm = m.atualizadoEm = agora();
      m.meta = Object.assign(m.meta || {}, { data: agora().slice(0, 10) });
      const o = O.normalizar(m);
      S.lista.push(o); S.atualId = o.id; S.aba = 'dados'; tocar(); render();
      toast('Modelo "' + o.nome + '" carregado. Ajuste os dados do cliente e grave.');
      const p = $('[data-k="meta.cliente"]'); if (p) p.focus();
    } else if (a === 'admin-atualizar') {
      carregarAdmin();
    } else if (a === 'admin-copiar') {
      const c = S.adm && S.adm.contas.find(x => x.uid === el.dataset.uid);
      const o0 = c && c.orcamentos.find(x => x.id === el.dataset.id);
      if (!o0) return;
      const o = O.normalizar(clone(o0));
      o.id = O.uid('o'); o.criadoEm = o.atualizadoEm = agora(); delete o.recebido;
      o.nome = (o.nome || 'Orçamento') + ' (de ' + (c.email || 'cliente') + ')';
      S.lista.push(o); S.atualId = o.id; S.aba = 'dados'; tocar(); render(); window.scrollTo(0, 0);
      toast('Copiado para a sua conta: ' + o.nome);
    } else if (a === 'enviar') {
      const alvo = S.lista.find(o => o.id === el.dataset.id);
      if (!alvo) return;
      const para = (window.prompt('Enviar uma cópia de "' + (alvo.nome || 'orçamento') + '" para qual e-mail (conta Google do cliente)?') || '').trim();
      if (!para) return;
      const o = clone(alvo); delete o.recebido;
      Armazem.chamar('admin-enviar', { para, orcamento: o })
        .then(() => { toast('Enviado para ' + para + '. Aparece na conta do cliente quando ele entrar.'); S.adm = null; })
        .catch(e => toast('Não foi possível enviar: ' + e.message, 6000));
    } else if (a === 'abrir') {
      S.atualId = el.dataset.id; S.aba = 'dados'; tocar(); render(); window.scrollTo(0, 0);
    } else if ((a === 'duplicar' || a === 'excluir') && (el.dataset.id || d)) {
      const alvo = el.dataset.id ? S.lista.find(o => o.id === el.dataset.id) : d;
      if (!alvo) return;
      const rotuloAlvo = (alvo.meta.cliente ? alvo.meta.cliente + ' — ' : '') + (alvo.nome || 'Sem nome');
      if (a === 'duplicar') {
        const o = clone(alvo); o.id = O.uid('o'); o.nome = (alvo.nome || 'Orçamento') + ' (cópia)'; o.criadoEm = o.atualizadoEm = agora();
        S.lista.push(o); S.atualId = o.id; if (!el.dataset.id) S.aba = 'dados'; tocar(); render(); toast('Cópia criada: ' + o.nome);
      } else {
        if (!confirm('Excluir o orçamento "' + rotuloAlvo + '"? Não dá para desfazer.')) return;
        S.lista = S.lista.filter(o => o.id !== alvo.id); S.excluidos[alvo.id] = agora();
        if (S.atualId === alvo.id) S.atualId = (S.lista[S.lista.length - 1] || {}).id || null;
        tocar(); render(); toast('Orçamento excluído.');
      }
    } else if (a === 'gravar') {
      const semCli = d && !String(d.meta.cliente || '').trim();
      if (semCli) registrarCargos();   // o cadastro de cargos e salários é atualizado do mesmo jeito
      gravar(!semCli);
      if (semCli) {
        toast('Gravado, mas falta o nome do cliente: preencha "Cliente" para identificar o orçamento em "Orçamentos criados".', 5000);
        if (S.aba !== 'dados') { S.aba = 'dados'; render(); }
        const c = $('[data-k="meta.cliente"]'); if (c) { c.focus(); c.classList.add('falta'); }
      }
    }
    else if (a === 'add-cargo') { d.cargos.push(O.novoCargo()); tocar(); render(); const ins = $$('[data-k$=".cargo"]'); if (ins.length) ins[ins.length - 1].focus(); }
    else if (a === 'rem-cargo') {
      const c = d.cargos[+el.dataset.i];
      if ((c.cargo || c.salario) && !confirm('Remover o cargo "' + (c.cargo || 'sem nome') + '"?')) return;
      d.cargos.splice(+el.dataset.i, 1); tocar(); render();
    } else if (a === 'add-item') {
      ler(el.dataset.lista).push(el.dataset.lista === '@catalogo' ? { id: O.uid('k'), nome: '', piso: 0 } : { nome: '', valor: 0 }); tocar(); render();
      const l = $$(`[data-k^="${el.dataset.lista}."][data-t="txt"]`); if (l.length) l[l.length - 1].focus();
    } else if (a === 'rem-item') { ler(el.dataset.lista).splice(+el.dataset.i, 1); tocar(); render(); }
    else if (a === 'add-insumo') {
      d.insumos.push({ id: O.uid('i'), item: el.dataset.item, qtd: Math.max(1, Math.round(val('funcionarios')) || 1), valor: 0, per: el.dataset.per || 'mensal' });
      tocar(); render();
      const j = d.insumos.length - 1;
      const alvo = $(`[data-k="insumos.${j}.${el.dataset.item ? 'valor' : 'item'}"]`); if (alvo) alvo.focus();
    } else if (a === 'padroes') {
      if (!confirm('Voltar todos os parâmetros aos valores padrão?')) return;
      d.params = O.paramsPadrao(d.regime); tocar(); render();
    } else if (a === 'excel') exportarExcel();
    else if (a === 'imprimir') window.print();
  }

  function exportarExcel() {
    const d = atual();
    try {
      const info = {
        titulo: 'PLANILHA DE CUSTOS E FORMAÇÃO DE PREÇO',
        cabecalho: [['Proponente', d.meta.empresa], ['Cliente', d.meta.cliente], ['Serviço', d.meta.servico], ['Local', d.meta.local],
          ['Data', dataBR(d.meta.data)], ['Validade', d.meta.validadeDias ? d.meta.validadeDias + ' dias' : ''], ['Regime', O.REGIMES[d.regime] + ' — faturamento ' + d.params.ano]].filter(([, v]) => v),
      };
      const bytes = X.gerar(S.orc, S.calc, info);
      const nome = ('Orcamento ' + (d.meta.cliente || d.nome || '') + ' ' + (d.meta.data || '')).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w .-]+/g, '').replace(/\s+/g, ' ').trim() + '.xlsx';
      const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: nome });
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast('Excel gerado: ' + nome);
    } catch (e) { toast('Não foi possível gerar o Excel: ' + e.message, 5000); }
  }

  function ligar() {
    const app = $('#app');
    app.addEventListener('input', aoDigitar);
    app.addEventListener('change', aoMudar);
    app.addEventListener('click', aoClicar);
    app.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.matches('input.in')) ev.target.blur(); });
    window.addEventListener('beforeprint', () => { if (S.aba !== 'orcamento' && atual()) { S.aba = 'orcamento'; render(); } });
  }

  // ───────────────────────── início ─────────────────────────
  async function iniciar() {
    ligar();
    await Armazem.iniciar();
    try {
      const d = await Armazem.carregar();
      if (d && Array.isArray(d.orcamentos)) {
        S.lista = d.orcamentos.filter(x => x && x.versao === 2).map(O.normalizar);
        S.antigos = d.orcamentos.filter(x => x && x.id && x.versao !== 2);   // formato anterior: preservados, não exibidos
        S.excluidos = d.excluidos || {};
        S.catalogo = Array.isArray(d.catalogo) ? d.catalogo.filter(x => x && x.nome) : [];
        S.atualId = S.lista.some(x => x.id === d.atual) ? d.atual : (S.lista[S.lista.length - 1] || {}).id || null;
        if (Array.isArray(d.recebidos) && d.recebidos.length) setTimeout(() => toast('Você recebeu da STARQIA: ' + d.recebidos.join(', '), 7000), 400);
      }
      S.status = Armazem.modo === 'area' ? 'Dados da sua conta' : Armazem.modo === 'local' ? 'Dados neste navegador' : 'Sem armazenamento';
    } catch (e) {
      S.status = 'Não foi possível carregar: ' + e.message; S.statusErro = true;
    }
    S.aba = S.lista.length ? 'lista' : 'novo';
    render();
  }
  iniciar();
})();
