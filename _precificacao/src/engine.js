/*
 * STARQIA.GCOS – Precificação: motor de fórmulas
 *
 * Funções puras (sem DOM). Rodam no navegador e no Node (testes).
 *
 * Um orçamento tem parâmetros e blocos; cada bloco tem linhas. Cada linha tem
 * três células com fórmula: qtd, valor e resultado. Tudo pode referenciar tudo
 * pelo nome:
 *   nome            → resultado da linha, valor do parâmetro ou total do bloco
 *   nome.qtd        → quantidade da linha (ou soma das quantidades do bloco)
 *   nome.valor      → valor da linha (ou soma dos valores do bloco)
 *   qtd, valor      → campos da própria linha
 * Sintaxe pt-BR: vírgula decimal (1.681,71 ou 1681,71), ";" separa argumentos,
 * 20% = 0,2. Funções: SE, SOMA, MIN, MAX, ARRED, ABS, E, OU, NAO.
 */
(function (global) {
  'use strict';

  // ───────────────────────── tokenizador ─────────────────────────
  const RE_NUM_BR = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?/;   // 1.681,71
  const RE_NUM = /^\d+(?:[.,]\d+)?/;                    // 1681,71 | 1681.71
  const RE_ID = /^[A-Za-z_À-ÿ][\wÀ-ÿ]*(?:\.[A-Za-z_][\w]*)?/;
  const OPS = ['<=', '>=', '<>', '+', '-', '*', '/', '^', '(', ')', ';', '<', '>', '=', '%'];

  function tokenizar(src) {
    const t = [];
    let s = String(src == null ? '' : src).trim();
    if (s.startsWith('=')) s = s.slice(1);
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
      const resto = s.slice(i);
      let m = RE_NUM_BR.exec(resto);
      if (m) { t.push({ k: 'n', v: Number(m[0].replace(/\./g, '').replace(',', '.')) }); i += m[0].length; continue; }
      m = RE_NUM.exec(resto);
      if (m) { t.push({ k: 'n', v: Number(m[0].replace(',', '.')) }); i += m[0].length; continue; }
      m = RE_ID.exec(resto);
      if (m) { t.push({ k: 'id', v: m[0] }); i += m[0].length; continue; }
      const op = OPS.find(o => resto.startsWith(o));
      if (op) { t.push({ k: 'op', v: op }); i += op.length; continue; }
      throw new ErroFormula('Caractere inválido: "' + c + '"');
    }
    return t;
  }

  function ErroFormula(msg) { this.message = msg; }
  ErroFormula.prototype = Object.create(Error.prototype);
  ErroFormula.prototype.name = 'ErroFormula';

  // ───────────────────────── parser (descida recursiva) ─────────────────────────
  function analisar(src) {
    const tk = tokenizar(src);
    if (!tk.length) return { t: 'n', v: 0 };
    let p = 0;
    const ver = v => tk[p] && tk[p].k === 'op' && tk[p].v === v;
    const espera = v => { if (!ver(v)) throw new ErroFormula('Esperado "' + v + '"'); p++; };

    function comparacao() {
      let a = soma();
      while (tk[p] && tk[p].k === 'op' && ['<', '>', '<=', '>=', '=', '<>'].includes(tk[p].v)) {
        const op = tk[p++].v; a = { t: 'b', op, a, b: soma() };
      }
      return a;
    }
    function soma() {
      let a = produto();
      while (ver('+') || ver('-')) { const op = tk[p++].v; a = { t: 'b', op, a, b: produto() }; }
      return a;
    }
    // Precedência igual à do Excel: -2^2 = 4 e 2^3^2 = 64
    function produto() {
      let a = potencia();
      while (ver('*') || ver('/')) { const op = tk[p++].v; a = { t: 'b', op, a, b: potencia() }; }
      return a;
    }
    function potencia() {
      let a = unario();
      while (ver('^')) { p++; a = { t: 'b', op: '^', a, b: unario() }; }
      return a;
    }
    function unario() {
      if (ver('-')) { p++; return { t: 'u', a: unario() }; }
      if (ver('+')) { p++; return unario(); }
      return posfixo();
    }
    function posfixo() {
      let a = primario();
      while (ver('%')) { p++; a = { t: 'b', op: '/', a, b: { t: 'n', v: 100 } }; }
      return a;
    }
    function primario() {
      const k = tk[p];
      if (!k) throw new ErroFormula('Fórmula incompleta');
      if (k.k === 'n') { p++; return { t: 'n', v: k.v }; }
      if (k.k === 'id') {
        p++;
        if (ver('(')) {
          p++;
          const args = [];
          if (!ver(')')) { args.push(comparacao()); while (ver(';')) { p++; args.push(comparacao()); } }
          espera(')');
          if (!Object.prototype.hasOwnProperty.call(FUNCOES, k.v.toUpperCase())) throw new ErroFormula('Função desconhecida: ' + k.v);
          return { t: 'f', f: k.v.toUpperCase(), args };
        }
        return { t: 'r', nome: k.v };
      }
      if (ver('(')) { p++; const e = comparacao(); espera(')'); return e; }
      throw new ErroFormula('Símbolo inesperado: "' + k.v + '"');
    }

    const arv = comparacao();
    if (p < tk.length) throw new ErroFormula('Símbolo inesperado: "' + tk[p].v + '"');
    return arv;
  }

  const somaArgs = a => a.reduce((s, x) => s + x, 0);
  const FUNCOES = {
    SOMA: somaArgs, SUM: somaArgs,
    MIN: a => (a.length ? Math.min.apply(null, a) : 0),
    MAX: a => (a.length ? Math.max.apply(null, a) : 0),
    ABS: a => Math.abs(a[0] || 0),
    ARRED: a => { const d = Math.pow(10, a[1] || 0); return Math.round((a[0] || 0) * d) / d; },
    ROUND: a => FUNCOES.ARRED(a),
    E: a => (a.every(x => x) ? 1 : 0), AND: a => FUNCOES.E(a),
    OU: a => (a.some(x => x) ? 1 : 0), OR: a => FUNCOES.OU(a),
    NAO: a => (a[0] ? 0 : 1), NOT: a => FUNCOES.NAO(a),
    SE: null, IF: null, // avaliação preguiçosa, tratada em avaliar()
  };

  function avaliar(no, ref) {
    switch (no.t) {
      case 'n': return no.v;
      case 'r': return ref(no.nome);
      case 'u': return -avaliar(no.a, ref);
      case 'b': {
        const a = avaliar(no.a, ref), b = avaliar(no.b, ref);
        switch (no.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': return b === 0 ? (a === 0 ? 0 : NaN) : a / b;
          case '^': return Math.pow(a, b);
          case '<': return a < b ? 1 : 0; case '>': return a > b ? 1 : 0;
          case '<=': return a <= b + 1e-12 ? 1 : 0; case '>=': return a + 1e-12 >= b ? 1 : 0;
          case '=': return Math.abs(a - b) < 1e-9 ? 1 : 0; case '<>': return Math.abs(a - b) < 1e-9 ? 0 : 1;
        }
        throw new ErroFormula('Operador inválido');
      }
      case 'f': {
        if (no.f === 'SE' || no.f === 'IF') {
          const c = avaliar(no.args[0], ref);
          const ramo = c ? no.args[1] : no.args[2];
          return ramo ? avaliar(ramo, ref) : 0;
        }
        return FUNCOES[no.f](no.args.map(x => avaliar(x, ref)));
      }
    }
    throw new ErroFormula('Expressão inválida');
  }

  // Cache de árvores: a mesma fórmula é avaliada muitas vezes (simulação por ano)
  const cacheArv = new Map();
  function arvore(src) {
    const k = String(src == null ? '' : src);
    let a = cacheArv.get(k);
    if (!a) { a = analisar(k); if (cacheArv.size > 5000) cacheArv.clear(); cacheArv.set(k, a); }
    return a;
  }

  /** Referências (nomes) usadas por uma fórmula. Ignora erros de sintaxe. */
  function referencias(src) {
    const out = new Set();
    try { tokenizar(src).forEach((t, i, a) => { if (t.k === 'id' && !(a[i + 1] && a[i + 1].v === '(')) out.add(t.v); }); } catch (e) { /* ignora */ }
    return [...out];
  }

  // ───────────────────────── cálculo do orçamento ─────────────────────────
  const RESERVADOS = new Set(['qtd', 'valor', ...Object.keys(FUNCOES).map(s => s.toLowerCase())]);
  const k = s => String(s || '').toLowerCase();

  /** Mapa de nomes do orçamento. Devolve também nomes duplicados/ inválidos. */
  function indexar(orc) {
    const nomes = new Map();
    const problemas = [];
    const add = (nome, ent) => {
      const kk = k(nome);
      if (!kk) return;
      if (!/^[a-z_à-ÿ][\wà-ÿ]*$/i.test(nome)) problemas.push('Nome inválido: ' + nome);
      if (RESERVADOS.has(kk)) problemas.push('Nome reservado: ' + nome);
      if (nomes.has(kk)) problemas.push('Nome repetido: ' + nome);
      else nomes.set(kk, ent);
    };
    (orc.parametros || []).forEach(p => add(p.nome, { tipo: 'p', obj: p }));
    (orc.blocos || []).forEach(b => {
      add(b.ref, { tipo: 'b', obj: b });
      (b.linhas || []).forEach(l => add(l.nome, { tipo: 'l', obj: l, bloco: b }));
    });
    return { nomes, problemas };
  }

  /**
   * Calcula tudo. `sobrepor` substitui valores de parâmetros (ex.: { ano: 2029 }).
   * Retorna { valor(nome), celulas: Map(id → {v, erro}), problemas }.
   */
  function calcular(orc, sobrepor) {
    const { nomes, problemas } = indexar(orc);
    const sob = {};
    Object.keys(sobrepor || {}).forEach(n => { sob[k(n)] = sobrepor[n]; });
    const memo = new Map();          // chave → número
    const erros = new Map();         // chave → mensagem
    const andamento = new Set();
    const herdados = new Set();      // chaves cujo erro só vem de uma dependência
    const pilha = [];

    function celula(chave, src, ctxLinha) {
      if (memo.has(chave)) return memo.get(chave);
      if (andamento.has(chave)) throw new ErroFormula('Referência circular');
      andamento.add(chave);
      const quadro = { herdou: false };
      pilha.push(quadro);
      let v;
      try {
        v = avaliar(arvore(src), nome => {
          const x = resolver(nome, ctxLinha);
          if (typeof x === 'number' && isNaN(x)) quadro.herdou = true;
          return x;
        });
        if (typeof v !== 'number' || !isFinite(v)) {
          if (!erros.has(chave)) {
            if (quadro.herdou) { erros.set(chave, 'Depende de item com erro'); herdados.add(chave); }
            else erros.set(chave, 'Resultado inválido (divisão por zero?)');
          }
          v = NaN;
        }
      } catch (e) {
        pilha.pop();
        if (e instanceof ErroFormula && e.message === 'Referência circular') { andamento.delete(chave); erros.set(chave, 'Referência circular'); memo.set(chave, NaN); throw e; }
        erros.set(chave, e.message || String(e));
        v = NaN;
        pilha.push(quadro);
      }
      pilha.pop();
      andamento.delete(chave);
      memo.set(chave, v);
      return v;
    }

    const lin = (l, campo) => {
      const src = campo === 'r' ? l.formula : l[campo];
      return celula('l:' + l.id + ':' + campo, src, l);
    };
    const somaBloco = (b, campo) => (b.linhas || []).filter(l => l.soma !== false).reduce((s, l) => s + lin(l, campo), 0);
    const totalBloco = b => {
      const chave = 'b:' + b.id;
      if (b.total && String(b.total).trim()) return celula(chave, b.total, null);
      if (memo.has(chave)) return memo.get(chave);
      if (andamento.has(chave)) throw new ErroFormula('Referência circular');
      andamento.add(chave);
      let v;
      try { v = somaBloco(b, 'r'); } finally { andamento.delete(chave); }
      memo.set(chave, v);
      return v;
    };

    function resolver(nome, ctxLinha) {
      const nk = k(nome);
      if (ctxLinha && (nk === 'qtd' || nk === 'valor')) return lin(ctxLinha, nk);
      const [base, campo] = nk.split('.');
      if (!campo && Object.prototype.hasOwnProperty.call(sob, base)) return Number(sob[base]);
      const ent = nomes.get(base);
      if (!ent) throw new ErroFormula('Nome desconhecido: ' + nome);
      if (ent.tipo === 'p') {
        if (campo) throw new ErroFormula('Parâmetro não tem ".' + campo + '": ' + nome);
        return celula('p:' + ent.obj.id, ent.obj.formula, null);
      }
      if (ent.tipo === 'l') {
        if (!campo) return lin(ent.obj, 'r');
        if (campo === 'qtd' || campo === 'valor') return lin(ent.obj, campo);
        throw new ErroFormula('Campo desconhecido: ' + nome);
      }
      // bloco
      if (!campo) return totalBloco(ent.obj);
      if (campo === 'qtd' || campo === 'valor') return somaBloco(ent.obj, campo);
      throw new ErroFormula('Campo desconhecido: ' + nome);
    }

    // Avalia tudo (para a tela mostrar cada célula)
    const tentar = f => { try { return f(); } catch (e) { return NaN; } };
    (orc.parametros || []).forEach(p => tentar(() => celula('p:' + p.id, p.formula, null)));
    (orc.blocos || []).forEach(b => {
      (b.linhas || []).forEach(l => { tentar(() => lin(l, 'qtd')); tentar(() => lin(l, 'valor')); tentar(() => lin(l, 'r')); });
      tentar(() => totalBloco(b));
    });

    return {
      problemas,
      v: (chave) => (memo.has(chave) ? memo.get(chave) : NaN),
      erro: (chave) => erros.get(chave) || null,
      erroRaiz: (chave) => (herdados.has(chave) ? null : erros.get(chave) || null),
      valor: (nome) => tentar(() => resolver(nome, null)),
      qtdBloco: b => tentar(() => somaBloco(b, 'qtd')),
      valorBloco: b => tentar(() => somaBloco(b, 'valor')),
      totalBloco: b => tentar(() => totalBloco(b)),
      existe: nome => nomes.has(k(String(nome).split('.')[0])),
    };
  }

  /** Mesma conta para vários anos (transição da reforma tributária). */
  function simularAnos(orc, anos, nomesSaida) {
    return anos.map(ano => {
      const r = calcular(orc, { ano });
      const linha = { ano };
      nomesSaida.forEach(n => { linha[n] = r.valor(n); });
      return linha;
    });
  }

  /** Troca um nome em todas as fórmulas (inclusive nome.qtd / nome.valor). */
  function renomear(orc, antigo, novo) {
    if (!antigo || !novo || k(antigo) === k(novo) && antigo === novo) return 0;
    const esc = antigo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(^|[^\\wÀ-ÿ.])' + esc + '(?![\\wÀ-ÿ])', 'gi');
    let n = 0;
    const troca = s => {
      if (s == null || s === '') return s;
      const r = String(s).replace(re, (m, pre) => { n++; return pre + novo; });
      return r;
    };
    (orc.parametros || []).forEach(p => { p.formula = troca(p.formula); });
    (orc.blocos || []).forEach(b => {
      b.total = troca(b.total);
      (b.linhas || []).forEach(l => { l.qtd = troca(l.qtd); l.valor = troca(l.valor); l.formula = troca(l.formula); });
    });
    if (orc.simulacao && Array.isArray(orc.simulacao.nomes)) orc.simulacao.nomes = orc.simulacao.nomes.map(x => (k(x) === k(antigo) ? novo : x));
    return n;
  }

  /** Gera um nome válido e único a partir de um texto. */
  function nomeLivre(orc, texto, maiusculo) {
    let base = String(texto || 'item').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').split('_').filter(Boolean).slice(0, 3).join('_') || 'item';
    if (/^\d/.test(base)) base = 'x_' + base;
    if (RESERVADOS.has(base)) base += '_1';
    if (maiusculo) base = base.toUpperCase();
    const { nomes } = indexar(orc);
    let nome = base, i = 2;
    while (nomes.has(k(nome))) nome = base + '_' + (i++);
    return nome;
  }

  // ───────────────────────── formatação pt-BR ─────────────────────────
  const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const NF2 = nf(2), NF4 = nf(4), NF0 = nf(0);
  function fmt(v, tipo) {
    if (typeof v !== 'number' || isNaN(v)) return '#ERRO';
    if (Math.abs(v) < 5e-10) v = 0;                       // evita "-0,00"
    if (tipo === 'pct') return NF2.format(v * 100) + '%';
    if (tipo === 'num') return Math.abs(v - Math.round(v)) < 1e-9 ? NF0.format(v) : NF4.format(v).replace(/0{1,2}$/, '');
    const r = NF2.format(Math.abs(v));
    return r === '0,00' ? 'R$ 0,00' : (v < 0 ? '-R$ ' : 'R$ ') + r;
  }

  const api = { tokenizar, analisar, avaliar, referencias, calcular, simularAnos, renomear, nomeLivre, indexar, fmt, ErroFormula, RESERVADOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PrecEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
