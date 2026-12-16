// Testes do orçamento simplificado e da exportação Excel: node --test _precificacao/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.PrecEngine = require('../src/engine.js');
const E = globalThis.PrecEngine;
const O = require('../src/orcamento.js');
const X = require('../src/xlsx.js');

const perto = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `esperado ${b}, veio ${a}`);

function exemplo(regime, ano) {
  const d = O.novo(regime);
  if (ano) d.params.ano = ano;
  d.cargos = [
    { id: 'a', cargo: 'Porteiro', salario: 1681.71, qtd: 4, escala: '12x36', adic: { sim: true, pct: 0.3 }, he: { sim: true, pct: 0.5, horas: 10 }, outros: [{ nome: 'Gratificação', valor: 100 }] },
    { id: 'b', cargo: 'Folguista', salario: 1681.71, qtd: 1, escala: '5x2', adic: { sim: false, pct: 0 }, he: { sim: false, pct: 0, horas: 0 }, outros: [] },
  ];
  Object.assign(d.beneficios, { vt: 4.2, va: 20.61, cesta: 123.82, seguro: 15, plano: 0, agf: 13.67, ppr: 290.5, outros: [{ nome: 'Vale-refeição', valor: 200 }] });
  d.insumos = [{ item: 'Uniforme', qtd: 5, valor: 300, per: 'anual' }, { item: 'Material de limpeza', qtd: 1, valor: 150, per: 'mensal' }];
  return d;
}

test('Parte I: salário, adicional %, hora extra pela jornada e outros adicionais', () => {
  const d = exemplo('simples');
  const o = O.gerar(d), c = E.calcular(o);
  assert.deepEqual(c.problemas, []);
  perto(c.valor('c1'), 4 * 1681.71);
  perto(c.valor('c1_adic'), 4 * 1681.71 * 0.3);
  perto(c.valor('c1_he'), 4 * (1681.71 * 1.3) / 192 * 1.5 * 10);   // (salário + adicional) ÷ jornada × 150% × horas
  perto(c.valor('c1_o1'), 400);
  perto(c.valor('c2'), 1681.71);
  d.params.jornada = 210;
  perto(E.calcular(O.gerar(d)).valor('c1_he'), 4 * (1681.71 * 1.3) / 210 * 1.5 * 10);
});

test('Parte II: VT = passagem × 2 × dias da escala (31 dias); PPR ÷ 12; por funcionário', () => {
  const c = E.calcular(O.gerar(exemplo('simples')));
  perto(c.valor('vale_transporte'), 4.2 * 2 * (4 * 16 + 1 * 23));
  perto(c.valor('auxilio_alimentacao'), 20.61 * (4 * 16 + 1 * 23));   // valor diário × dias da escala
  // desconto do VT: 6% do salário, limitado ao VT de cada funcionário
  perto(c.valor('desc_vt'), -(4 * Math.min(0.06 * 1681.71, 4.2 * 2 * 16) + 1 * Math.min(0.06 * 1681.71, 4.2 * 2 * 23)));
  perto(c.valor('cesta_basica'), 5 * 123.82);
  perto(c.valor('ppr'), 5 * 290.5 / 12);
  perto(c.valor('ben_o1'), 5 * 200);
});

test('Parte III: insumos mensais e anuais ÷ 12', () => {
  const c = E.calcular(O.gerar(exemplo('simples')));
  perto(c.valor('INSUMOS'), 5 * 300 / 12 + 150);
});

test('encargos do Simples Anexo IV somam 71,70% da remuneração', () => {
  const c = E.calcular(O.gerar(exemplo('simples')));
  perto(c.valor('ENCARGOS') / c.valor('REMUNERACAO'), 0.71701, 0.0001);
});

test('regime normal: CBS/IBS entram em 2027 e PIS/COFINS saem', () => {
  const c26 = E.calcular(O.gerar(exemplo('presumido', 2026)));
  const c27 = E.calcular(O.gerar(exemplo('presumido', 2027)));
  assert.equal(c26.valor('TRIB_FORA'), 0);
  assert.ok(c27.valor('TRIB_FORA') > 0);
  assert.equal(c27.valor('pis'), 0);
  for (const reg of ['simples', 'presumido', 'real']) assert.deepEqual(E.calcular(O.gerar(exemplo(reg))).problemas, []);
});

test('orçamento novo, vazio, calcula sem erro e dá nota zero', () => {
  for (const reg of ['simples', 'presumido', 'real']) {
    const c = E.calcular(O.gerar(O.novo(reg)));
    assert.deepEqual(c.problemas, []);
    assert.equal(c.valor('total_nota'), 0, reg + ': nota deveria ser zero sem nada preenchido');
  }
});

// Avalia as fórmulas do Excel gerado (subconjunto usado: + - * / ^ %, comparações, SUM, IF, AND, MIN, MAX)
function avaliarPlanilha(arquivos) {
  const folhas = {};
  for (const [nome, i] of [['Orçamento', 1], ['Parâmetros', 2]]) {
    const x = arquivos.find(a => a.nome === `xl/worksheets/sheet${i}.xml`).dados;
    const cel = {};
    for (const m of x.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(.*?)<\/c>)/g)) {
      const corpo = m[2] || '';
      const f = /<f>(.*?)<\/f>/.exec(corpo), v = /<v>(.*?)<\/v>/.exec(corpo);
      cel[m[1]] = { f: f ? f[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"') : null, v: v ? Number(v[1]) : null, inl: /inlineStr/.test(m[0]) };
    }
    folhas[nome] = cel;
  }
  const memo = new Map();
  function valor(folha, ref) {
    const k = folha + '!' + ref;
    if (memo.has(k)) return memo.get(k);
    const c = folhas[folha][ref];
    let v = 0;
    if (c && c.f) {
      const js = c.f
        .replace(/'Parâmetros'!\$B\$(\d+)/g, (_, r) => `V('Parâmetros','B${r}')`)
        .replace(/'Orçamento'!([A-E])(\d+)/g, (_, a, r) => `V('Orçamento','${a}${r}')`)
        .replace(/(?<![A-Za-z'])([A-E])(\d+)(?![\d(])/g, (_, a, r) => `V('${folha}','${a}${r}')`)
        .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')
        .replace(/<>/g, '!=').replace(/([^<>!=])=(?!=)/g, '$1==').replace(/\^/g, '**');
      v = Function('V', 'SUM', 'IF', 'AND', 'MIN', 'MAX', 'return ' + js)(
        (f, r) => valor(f, r), (...a) => a.reduce((s, x) => s + x, 0), (c2, a, b) => (c2 ? a : b), (...a) => (a.every(Boolean) ? 1 : 0), Math.min, Math.max);
    } else if (c && c.v != null) v = c.v;
    memo.set(k, v);
    return v;
  }
  return { folhas, valor };
}

test('Excel: cada fórmula exportada dá o mesmo valor que o sistema', () => {
  for (const [reg, ano] of [['simples', 2027], ['presumido', 2026], ['presumido', 2030], ['real', 2027]]) {
    const o = O.gerar(exemplo(reg, ano)), c = E.calcular(o);
    const arq = X.gerar(o, c, { cabecalho: [['Cliente', 'Teste & Cia <ok>']], cru: true });
    const { folhas, valor } = avaliarPlanilha(arq);
    let n = 0;
    for (const [nome, cel] of Object.entries(folhas)) {
      for (const [ref, x] of Object.entries(cel)) {
        if (!x.f) continue;
        n++;
        const v = valor(nome, ref);
        assert.ok(Math.abs(v - x.v) <= 0.005 + Math.abs(x.v) * 1e-9, `${reg} ${ano} ${nome}!${ref} = ${x.f}: Excel ${v}, sistema ${x.v}`);
      }
    }
    assert.ok(n > 60, 'poucas fórmulas: ' + n);
    // o total da nota está lá
    const tot = Object.entries(folhas['Orçamento']).find(([, x]) => x.v != null && Math.abs(x.v - c.valor('total_nota')) < 0.001);
    assert.ok(tot, 'total da nota no Excel');
  }
});

test('Excel: pacote zip válido (assinaturas e CRC)', () => {
  const o = O.gerar(exemplo('simples')), c = E.calcular(o);
  const z = X.gerar(o, c, { cabecalho: [] });
  assert.equal(z[0], 0x50); assert.equal(z[1], 0x4b);
  const dv = new DataView(z.buffer);
  assert.equal(dv.getUint32(z.length - 22, true), 0x06054b50);
  assert.equal(dv.getUint16(z.length - 22 + 10, true), 7);
  assert.equal(X.crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
});

test('Descontos do empregado: VT limitado ao valor do VT; alimentação em % ou por dia', () => {
  const d = exemplo('simples');
  d.beneficios.vt = 2;                                   // VT baixo: 2 × 2 × 16 = 64 < 6% do salário
  let c = E.calcular(O.gerar(d));
  perto(c.valor('desc_vt'), -(4 * 64 + 1 * Math.min(0.06 * 1681.71, 2 * 2 * 23)));
  d.beneficios.va_desc_tipo = 'pct'; d.beneficios.va_desc = 0.2;
  c = E.calcular(O.gerar(d));
  perto(c.valor('desc_va'), -0.2 * 20.61 * 87);
  d.beneficios.va_desc_tipo = 'dia'; d.beneficios.va_desc = 1.5;
  c = E.calcular(O.gerar(d));
  perto(c.valor('desc_va'), -1.5 * 87);
  d.beneficios.va_desc = 50;                             // não passa do auxílio
  perto(E.calcular(O.gerar(d)).valor('desc_va'), -20.61 * 87);
  assert.deepEqual(E.calcular(O.gerar(d)).problemas, []);
});

test('Adicional de IRPJ: Sim = 3,2% do faturamento; Não = zero', () => {
  const d = exemplo('presumido');
  let c = E.calcular(O.gerar(d));
  perto(c.valor('irpj_adicional'), 0.032 * c.valor('fatura_sem_cbs_ibs'));
  d.params.irpj_adicional_sim = 0;
  c = E.calcular(O.gerar(d));
  assert.equal(c.valor('irpj_adicional'), 0);
  assert.deepEqual(c.problemas, []);
});

test('DAS: alíquota manual OU calculada pela receita bruta anual', () => {
  const d = exemplo('simples');
  d.params.das_informada = 0; d.params.rbt12 = 1800000; d.params.anexo = 4;
  let c = E.calcular(O.gerar(d));
  perto(c.valor('aliquota_simples'), (1800000 * 0.14 - 39780) / 1800000);   // Anexo IV, 4ª faixa
  d.params.aliquota_informada = 0.115;                                       // ignorada no modo "calcular"
  perto(E.calcular(O.gerar(d)).valor('aliquota_simples'), (1800000 * 0.14 - 39780) / 1800000);
  d.params.das_informada = 1;
  c = E.calcular(O.gerar(d));
  perto(c.valor('aliquota_simples'), 0.115);
  perto(c.valor('das'), 0.115 * c.valor('fatura_sem_cbs_ibs'));
  // orçamento antigo com alíquota preenchida abre no modo manual
  const antigo = exemplo('simples'); delete antigo.params.das_informada; antigo.params.aliquota_informada = 0.09;
  assert.equal(O.normalizar(antigo).params.das_informada, 1);
});

test('CBS + IBS padrão = 10,5%; orçamentos com o padrão antigo são atualizados', () => {
  const d = O.novo('presumido');
  perto(d.params.aliq_ref_cbs + d.params.aliq_ref_ibs, 0.105);
  const antigo = exemplo('presumido'); antigo.params.aliq_ref_cbs = 0.088; antigo.params.aliq_ref_ibs = 0.177;
  const n = O.normalizar(antigo);
  perto(n.params.aliq_ref_cbs + n.params.aliq_ref_ibs, 0.105);
  const meu = exemplo('presumido'); meu.params.aliq_ref_cbs = 0.09;          // valor alterado pelo usuário fica
  assert.equal(O.normalizar(meu).params.aliq_ref_cbs, 0.09);
});

test('Orçamento vindo do Simples e trocado para Presumido usa os tributos do Presumido', () => {
  const d = exemplo('simples');
  d.regime = 'presumido';                                // parâmetros continuam os do Simples
  const o = O.gerar(O.normalizar(d)), c = E.calcular(o);
  assert.deepEqual(c.problemas, []);
  const trib = o.blocos.find(b => b.ref === 'TRIB_DENTRO').linhas.map(l => l.id);
  assert.ok(!trib.includes('das'), 'não pode haver DAS no Presumido');
  for (const t of ['pis', 'cofins', 'irpj', 'csll', 'iss']) assert.ok(trib.includes(t), t);
  assert.ok(c.valor('cbs') > 0);
});

test('Adicional noturno por horas (8 h × noites da escala) + DSR; HE intrajornada 30 min/dia; desconto em outros benefícios', () => {
  const d = exemplo('presumido');
  const c0 = d.cargos[0];                                   // Porteiro 12x36, salário 1.681,71 + 30%
  c0.an = { sim: true, pct: 0.2, horas: 8 };
  let c = E.calcular(O.gerar(d));
  const vh = 1681.71 * 1.3 / 192;                           // valor-hora com o adicional
  perto(c.valor('c1_an'), 4 * vh * 0.2 * 8 * 16);
  perto(c.valor('c1_an_dsr'), 4 * vh * 0.2 * 8 * 16 / 25 * 5);
  perto(c.valor('c1_intra'), 4 * vh * 1.5 * 0.5 * 16);      // padrão: 30 min × 16 dias
  c0.he = { sim: true, pct: 0.5, horas: 10 };
  const c2 = E.calcular(O.gerar(d));
  perto(c2.valor('c1_he_dsr'), 4 * vh * 1.5 * 10 / 25 * 5);   // DSR das horas extras
  perto(c.valor('c2_intra'), 1 * 1681.71 / 192 * 1.5 * 0.5 * 23);
  c0.intra = { horas: 4 };
  perto(E.calcular(O.gerar(d)).valor('c1_intra'), 4 * vh * 1.5 * 4);
  c0.intra = { horas: 0 };                                  // intervalo concedido: sem linha
  assert.ok(!O.gerar(d).blocos[0].linhas.some(l => l.id === 'c1_intra'));
  d.beneficios.outros = [{ nome: 'Odontológico', valor: 28.31, desc: 11.6 }];
  c = E.calcular(O.gerar(d));
  perto(c.valor('ben_o1_desc'), -5 * 11.6);
  assert.deepEqual(c.problemas, []);
});

test('Excel: memória de cálculo nas colunas G e H, agrupadas (recolhíveis) e fora da área de impressão', () => {
  const d = exemplo('presumido');
  d.cargos[0].he = { sim: true, pct: 0.5, horas: 10 };
  const o = O.gerar(d), c = E.calcular(o);
  const arq = X.gerar(o, c, { cabecalho: [], cru: true });
  const s1 = arq.find(a => a.nome === 'xl/worksheets/sheet1.xml').dados;
  assert.match(s1, /<col min="7" max="7"[^>]*outlineLevel="1"/);
  assert.match(s1, /<col min="8" max="8"[^>]*outlineLevel="1"/);
  assert.match(s1, /outlineLevelCol="1"/);
  assert.match(s1, /Memória de cálculo/);
  assert.match(s1, /Jornada para cálculo de horas extras \[192\] × \(1 \+ 50%\) × 10 = R\$/);
  assert.match(arq.find(a => a.nome === 'xl/workbook.xml').dados, /\$A\$1:\$E\$/);
});
