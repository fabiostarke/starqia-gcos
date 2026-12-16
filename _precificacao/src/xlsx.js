/*
 * STARQIA.GCOS – Precificação: exportação para Excel (.xlsx) com fórmulas
 *
 * Sem bibliotecas: monta o pacote OOXML (zip sem compressão) direto no navegador.
 * Cada fórmula do orçamento (motor PrecEngine, sintaxe pt-BR com nomes) é traduzida
 * para fórmula do Excel com endereço de célula: linhas → C/D/E da própria linha,
 * totais de bloco → linha de total, parâmetros → aba "Parâmetros".
 * Os valores calculados vão junto (cache), então a planilha abre já preenchida
 * e o Excel recalcula ao abrir.
 */
(function (global) {
  'use strict';

  // ───────────────────────── zip (método "stored") ─────────────────────────
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
    return t;
  })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const utf8 = s => new TextEncoder().encode(s);

  function zip(arquivos) {
    const partes = [], central = [];
    let pos = 0;
    const d = new Date();
    const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of arquivos) {
      const nome = utf8(f.nome), dados = typeof f.dados === 'string' ? utf8(f.dados) : f.dados, crc = crc32(dados);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, hora, true); lh.setUint16(12, data, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, dados.length, true); lh.setUint32(22, dados.length, true); lh.setUint16(26, nome.length, true); lh.setUint16(28, 0, true);
      partes.push(new Uint8Array(lh.buffer), nome, dados);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, hora, true); ch.setUint16(14, data, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, dados.length, true); ch.setUint32(24, dados.length, true); ch.setUint16(28, nome.length, true);
      ch.setUint32(42, pos, true);
      central.push(new Uint8Array(ch.buffer), nome);
      pos += 30 + nome.length + dados.length;
    }
    const tamCentral = central.reduce((s, p) => s + p.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamCentral, true); fim.setUint32(16, pos, true);
    const tudo = partes.concat(central, [new Uint8Array(fim.buffer)]);
    const out = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
    let o = 0; for (const p of tudo) { out.set(p, o); o += p.length; }
    return out;
  }

  // ───────────────────────── XML ─────────────────────────
  const xml = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const col = i => { let s = ''; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

  // estilos (índices de cellXfs)
  const ST = { normal: 0, negrito: 1, titulo: 2, cab: 3, moeda: 4, pct: 5, num: 6, moedaN: 7, totTxt: 8, totMoeda: 9, finTxt: 10, finMoeda: 11, cinza: 12, pctN: 13, rotulo: 14, quebra: 15 };
  const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00;[Red]\\-&quot;R$&quot;\\ #,##0.00"/></numFmts>
<fonts count="5">
<font><sz val="10"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="10"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><sz val="9"/><color rgb="FF888888"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD9EAD3"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF00894A"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="16">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="10" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="3" fillId="4" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="10" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  // ───────────────────────── planilha ─────────────────────────
  function Folha() {
    const linhas = new Map();
    return {
      txt(ref, r, c, s, st) { this.put(r, c, `<c r="${ref || col(c) + r}" t="inlineStr" s="${st || 0}"><is><t xml:space="preserve">${xml(s)}</t></is></c>`); },
      num(r, c, v, st) { if (!Number.isFinite(v)) return this.txt(null, r, c, '', st); this.put(r, c, `<c r="${col(c) + r}" s="${st || 0}"><v>${v}</v></c>`); },
      fx(r, c, f, v, st) { this.put(r, c, `<c r="${col(c) + r}" s="${st || 0}"><f>${xml(f)}</f>${Number.isFinite(v) ? `<v>${v}</v>` : ''}</c>`); },
      vazio(r, c, st) { this.put(r, c, `<c r="${col(c) + r}" s="${st || 0}"/>`); },
      put(r, c, x) { if (!linhas.has(r)) linhas.set(r, new Map()); linhas.get(r).set(c, x); },
      xml(larguras, extra) {
        const rows = [...linhas.keys()].sort((a, b) => a - b).map(r => {
          const cs = [...linhas.get(r).entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]).join('');
          return `<row r="${r}">${cs}</row>`;
        }).join('');
        const grupo = (extra && extra.grupo) || [];          // colunas recolhíveis (agrupamento de tópicos do Excel)
        const cols = larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${grupo.includes(i + 1) ? ' outlineLevel="1"' : ''}/>`).join('');
        return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr>${grupo.length ? '<outlinePr summaryRight="0"/>' : ''}<pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="13.5"${grupo.length ? ' outlineLevelCol="1"' : ''}/><cols>${cols}</cols><sheetData>${rows}</sheetData>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="${extra && extra.altura || 0}"/></worksheet>`;
      },
    };
  }

  const FN = { SE: 'IF', SOMA: 'SUM', E: 'AND', OU: 'OR', NAO: 'NOT', 'NÃO': 'NOT', ARRED: 'ROUND' };

  /**
   * gerar(orc, calc, info) → Uint8Array do .xlsx
   * orc: estrutura do motor (PrecOrcamento.gerar); calc: PrecEngine.calcular(orc)
   * info: { titulo, cabecalho: [[rótulo, valor]…], nomeParametros }
   */
  function gerar(orc, calc, info) {
    const E = global.PrecEngine;
    const ABA_P = 'Parâmetros';
    const refP = r => `'${ABA_P}'!$B$${r}`;
    const fo = Folha(), fp = Folha();

    // posições
    const posP = new Map(), posL = new Map(), posB = new Map();
    let r = 1;
    fp.txt(null, r, 1, 'Parâmetros do orçamento (não aparecem na proposta)', ST.titulo); r += 1;
    fp.txt(null, r, 1, 'Altere os valores da coluna B: o orçamento recalcula sozinho.', ST.cinza); r += 2;
    fp.txt(null, r, 1, 'Parâmetro', ST.cab); fp.txt(null, r, 2, 'Valor', ST.cab); fp.txt(null, r, 3, 'Nome técnico', ST.cab); r++;
    let grupo = null;
    const paramsR = [];
    for (const p of orc.parametros) {
      if (p.grupo !== grupo) { grupo = p.grupo; r++; fp.txt(null, r, 1, grupo, ST.negrito); r++; }
      posP.set(p.nome.toLowerCase(), r); paramsR.push([p, r]); r++;
    }

    r = 1;
    fo.txt(null, r, 1, info.titulo || 'PLANILHA DE CUSTOS E FORMAÇÃO DE PREÇO', ST.titulo); r += 2;
    for (const [rot, val] of info.cabecalho || []) { fo.txt(null, r, 1, rot, ST.rotulo); fo.txt(null, r, 2, val, ST.normal); r++; }
    r++;
    for (const b of orc.blocos) {
      const pb = { cab: r, linhas: [] };
      r++;
      for (const l of b.linhas) { posL.set(l.nome.toLowerCase(), { r, b }); pb.linhas.push([l, r]); r++; }
      pb.total = b.ref === 'RESUMO' ? null : r;
      if (pb.total) r++;
      r++;
      posB.set(b.ref.toLowerCase(), pb);
    }

    // tradução das fórmulas
    function traduzir(src, ctx, emParam) {
      const tk = E.tokenizar(src);
      const pre = emParam ? "'Orçamento'!" : '';
      let out = '';
      for (let i = 0; i < tk.length; i++) {
        const t = tk[i];
        if (t.k === 'n') { out += String(t.v); continue; }
        if (t.k === 'op') { out += t.v === ';' ? ',' : t.v; continue; }
        const prox = tk[i + 1];
        if (prox && prox.k === 'op' && prox.v === '(') { const f = t.v.toUpperCase(); out += FN[f] || f; continue; }
        const nome = t.v.toLowerCase();
        if (ctx && (nome === 'qtd' || nome === 'valor')) { out += (nome === 'qtd' ? 'C' : 'D') + ctx; continue; }
        const [base, campo] = nome.split('.');
        if (posP.has(base)) { out += refP(posP.get(base)); continue; }
        if (posL.has(base)) { const rr = posL.get(base).r; out += pre + (campo === 'qtd' ? 'C' : campo === 'valor' ? 'D' : 'E') + rr; continue; }
        if (posB.has(base)) {
          const pb = posB.get(base);
          if (!campo) { out += pb.total ? pre + 'E' + pb.total : '0'; continue; }
          const c = campo === 'qtd' ? 'C' : 'D';
          const rs = pb.linhas.filter(([l]) => l.soma !== false).map(([, rr]) => pre + c + rr);
          out += rs.length ? `SUM(${rs.join(',')})` : '0';
          continue;
        }
        throw new Error('Nome desconhecido na exportação: ' + t.v);
      }
      return out;
    }
    const simples = src => { const tk = E.tokenizar(src); return tk.length === 1 && tk[0].k === 'n' ? tk[0].v : null; };
    const celula = (folha, rr, c, src, v, st, ctx, emParam) => {
      if (src == null || String(src).trim() === '') return folha.vazio(rr, c, st);
      const s = simples(src);
      if (s != null) return folha.num(rr, c, s, st);
      folha.fx(rr, c, traduzir(src, ctx, emParam), v, st);
    };
    const stDe = f => (f === 'pct' ? ST.pct : f === 'moeda' ? ST.moeda : ST.num);

    // memória de cálculo: a fórmula da linha escrita por extenso, com o valor de cada termo
    const linhaPorNome = new Map(), paramPorNome = new Map(), blocoPorRef = new Map();
    orc.blocos.forEach(b => { blocoPorRef.set(b.ref.toLowerCase(), b); b.linhas.forEach(l => linhaPorNome.set(l.nome.toLowerCase(), l)); });
    orc.parametros.forEach(p => paramPorNome.set(p.nome.toLowerCase(), p));
    const curto = t => String(t || '').split(' — ')[0].split(' (')[0].trim();
    const fmtM = (v, f) => (f === 'num' && Number.isInteger(v) && Math.abs(v) < 10000 ? String(v) : E.fmt(v, f));   // anos e contagens sem ponto de milhar
    const OPS = { '*': ' × ', '/': ' ÷ ', '+': ' + ', '-': ' − ', ';': '; ', '>=': ' ≥ ', '<=': ' ≤ ', '<>': ' ≠ ', '>': ' > ', '<': ' < ', '=': ' = ' };
    const NOMES_FN = { MIN: 'MÍN', MAX: 'MÁX' };
    function memoria(src, l, fmtRes, res) {
      if (src == null || String(src).trim() === '' || simples(src) != null) return '';
      let tk; try { tk = E.tokenizar(src); } catch (e) { return ''; }
      if (tk.length === 2 && tk[0].k === 'n' && tk[1].v === '%') return '';   // percentual digitado
      let out = '';
      for (let i = 0; i < tk.length; i++) {
        const t = tk[i], ant = tk[i - 1];
        if (t.k === 'n') { out += fmtM(t.v, 'num'); continue; }
        if (t.k === 'op') {
          const unario = t.v === '-' && (!ant || (ant.k === 'op' && ant.v !== ')' && ant.v !== '%'));
          out += unario ? '−' : (OPS[t.v] != null ? OPS[t.v] : t.v);
          continue;
        }
        const prox = tk[i + 1];
        if (prox && prox.k === 'op' && prox.v === '(') { const f = t.v.toUpperCase(); out += NOMES_FN[f] || f; continue; }
        const nome = t.v.toLowerCase();
        if (nome === 'qtd') { out += fmtM(calc.v('l:' + l.id + ':qtd'), 'num'); continue; }
        if (nome === 'valor') { out += E.fmt(calc.v('l:' + l.id + ':valor'), l.fmtValor === 'pct' ? 'pct' : 'moeda'); continue; }
        const [base, campo] = nome.split('.');
        const v = calc.valor(nome);
        if (paramPorNome.has(base)) {
          const p = paramPorNome.get(base), f = p.formato === 'pct' ? 'pct' : p.formato === 'moeda' ? 'moeda' : 'num';
          const rot = `${base.startsWith('dias_') && base !== 'dias_func' ? 'dias da escala ' : ''}${curto(p.desc)}`;
          if (tk.length === 1) return `Parâmetro "${rot}" = ${fmtM(v, f)}`;
          out += `${rot} [${fmtM(v, f)}]`;
          continue;
        }
        if (linhaPorNome.has(base)) {
          const ll = linhaPorNome.get(base);
          const f = campo === 'qtd' ? 'num' : campo === 'valor' && ll.fmtValor === 'pct' ? 'pct' : 'moeda';
          out += `${curto(ll.desc)}${campo === 'qtd' ? ' (qtde.)' : ''} [${E.fmt(v, f)}]`;
          continue;
        }
        if (blocoPorRef.has(base)) {
          const bb = blocoPorRef.get(base), soPct = bb.linhas.length && bb.linhas.every(x => x.fmtValor === 'pct');
          const f = campo === 'qtd' ? 'num' : soPct && (campo === 'valor' || Math.abs(v) <= 1) ? 'pct' : 'moeda';
          out += `${String(bb.titulo).split(' (')[0]} [${fmtM(v, f)}]`;
          continue;
        }
        out += t.v;
      }
      return out + ' = ' + E.fmt(res, fmtRes);
    }

    // aba Parâmetros
    for (const [p, rr] of paramsR) {
      fp.txt(null, rr, 1, p.desc, ST.normal);
      celula(fp, rr, 2, p.formula, calc.v('p:' + p.id), stDe(p.formato), null, true);
      fp.txt(null, rr, 3, p.nome + (p.oculto ? ' (calculado)' : ''), ST.cinza);
    }

    // aba Orçamento
    for (const b of orc.blocos) {
      const pb = posB.get(b.ref.toLowerCase());
      const rc = pb.cab;
      fo.txt(null, rc, 1, 'Cód.', ST.cab); fo.txt(null, rc, 2, b.titulo, ST.cab);
      fo.txt(null, rc, 3, b.colQtd || '', ST.cab); fo.txt(null, rc, 4, b.colValor || '', ST.cab); fo.txt(null, rc, 5, 'Total (R$)', ST.cab);
      fo.txt(null, rc, 7, 'Memória de cálculo — ' + (b.colValor === '%' ? '%' : 'valor unitário'), ST.cab); fo.txt(null, rc, 8, 'Memória de cálculo — total', ST.cab);
      for (const [l, rr] of pb.linhas) {
        const fin = l.destaque;
        fo.txt(null, rr, 1, l.cod, fin ? ST.finTxt : ST.normal);
        fo.txt(null, rr, 2, l.desc, fin ? ST.finTxt : ST.normal);
        celula(fo, rr, 3, l.qtd, calc.v('l:' + l.id + ':qtd'), fin ? ST.finTxt : ST.num, rr);
        celula(fo, rr, 4, l.valor, calc.v('l:' + l.id + ':valor'), fin ? ST.finTxt : (l.fmtValor === 'pct' ? ST.pct : ST.moeda), rr);
        celula(fo, rr, 5, l.formula, calc.v('l:' + l.id + ':r'), fin ? ST.finMoeda : ST.moeda, rr);
        const mu = memoria(l.valor, l, l.fmtValor === 'pct' ? 'pct' : 'moeda', calc.v('l:' + l.id + ':valor'));
        const tq = (() => { try { return E.tokenizar(l.qtd || ''); } catch (e) { return []; } })();
        const mq = tq.some(t => t.k === 'op') ? memoria(l.qtd, l, 'num', calc.v('l:' + l.id + ':qtd')) : '';
        const mt = (mq ? 'Qtde.: ' + mq + '  |  ' : '') + memoria(l.formula, l, 'moeda', calc.v('l:' + l.id + ':r'));
        if (mu) fo.txt(null, rr, 7, mu, ST.cinza);
        if (mt && !/^Qtde\.: .*\|  $/.test(mt)) fo.txt(null, rr, 8, mt, ST.cinza);
      }
      if (pb.total) {
        const somam = pb.linhas.filter(([l]) => l.soma !== false);
        const temPct = b.linhas.some(l => l.fmtValor === 'pct') && b.linhas.every(l => l.fmtValor === 'pct');
        fo.txt(null, pb.total, 1, '', ST.totTxt);
        fo.txt(null, pb.total, 2, 'Total — ' + b.titulo, ST.totTxt);
        fo.txt(null, pb.total, 3, '', ST.totTxt);
        if (temPct && somam.length) fo.fx(pb.total, 4, `SUM(${somam.map(([, rr]) => 'D' + rr).join(',')})`, somam.reduce((s, [l]) => s + (calc.v('l:' + l.id + ':valor') || 0), 0), ST.pctN);
        else fo.txt(null, pb.total, 4, '', ST.totTxt);
        const f = b.total && String(b.total).trim() ? traduzir(b.total, null) : (somam.length ? `SUM(${somam.map(([, rr]) => 'E' + rr).join(',')})` : '0');
        fo.fx(pb.total, 5, f, calc.valor(b.ref), ST.totMoeda);
      }
    }

    const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView activeTab="0"/></bookViews>
<sheets><sheet name="Orçamento" sheetId="1" r:id="rId1"/><sheet name="${ABA_P}" sheetId="2" r:id="rId2"/></sheets>
<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'Orçamento'!$A$1:$E$${r}</definedName></definedNames>
<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
    const arquivos = [
      { nome: '[Content_Types].xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { nome: '_rels/.rels', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { nome: 'xl/workbook.xml', dados: wb },
      { nome: 'xl/_rels/workbook.xml.rels', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nome: 'xl/styles.xml', dados: ESTILOS },
      { nome: 'xl/worksheets/sheet1.xml', dados: fo.xml([7, 58, 11, 15, 16, 2, 95, 60], { altura: 0, grupo: [7, 8] }) },
      { nome: 'xl/worksheets/sheet2.xml', dados: fp.xml([62, 16, 26]) },
    ];
    return info && info.cru ? arquivos : zip(arquivos);
  }

  const api = { gerar, zip, crc32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PrecXlsx = api;
})(typeof window !== 'undefined' ? window : globalThis);
