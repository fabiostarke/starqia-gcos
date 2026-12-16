// Testes do motor e dos modelos: node --test _precificacao/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../src/engine.js');
const M = require('../src/modelos.js');

const perto = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `esperado ${b}, veio ${a}`);
const linha = (o, nome) => o.blocos.flatMap(b => b.linhas).find(l => l.nome === nome);
const param = (o, nome) => o.parametros.find(p => p.nome === nome);
const um = src => E.calcular({ parametros: [{ id: 'p', nome: 'x', formula: src }], blocos: [] }).valor('x');

test('sintaxe pt-BR: vírgula decimal, milhar, %, ; e funções', () => {
  perto(um('1.681,71*2'), 3363.42);
  perto(um('1681,71 + 0.29'), 1682);
  perto(um('20%*100'), 20);
  perto(um('=SE(2>1;10;20)'), 10);
  perto(um('SE(1=2;10)'), 0);
  perto(um('SOMA(1;2;3)+MIN(4;5)-MAX(1;2)'), 8);
  perto(um('ARRED(2/3;2)'), 0.67);
  perto(um('-2^2'), 4);
  perto(um('2^3^2'), 64);
  perto(um('E(1;0)+OU(1;0)+NAO(0)'), 2);
  perto(um(''), 0);
  perto(um('0.500'), 0.5);
});

test('erros: nome desconhecido, sintaxe, circular', () => {
  const o = { parametros: [
    { id: 'a', nome: 'a', formula: 'b+1' }, { id: 'b', nome: 'b', formula: 'a+1' },
    { id: 'c', nome: 'c', formula: 'zzz*2' }, { id: 'd', nome: 'd', formula: '2+*3' },
  ], blocos: [] };
  const r = E.calcular(o);
  assert.match(r.erro('p:a') || r.erro('p:b'), /circular/);
  assert.match(r.erro('p:c'), /desconhecido/);
  assert.ok(r.erro('p:d'));
  assert.ok(isNaN(r.valor('c')));
});

test('linhas: qtd, valor, nome.qtd, totais de bloco e Σ', () => {
  const o = { parametros: [{ id: 'p1', nome: 'piso', formula: '1000' }], blocos: [
    { id: 'b1', ref: 'M1', linhas: [
      { id: 'l1', nome: 'a', qtd: '2', valor: 'piso', formula: 'qtd*valor' },
      { id: 'l2', nome: 'b', qtd: 'a.qtd+1', valor: '10%', formula: 'qtd*valor*piso' },
      { id: 'l3', nome: 'c', qtd: '9', valor: '9', formula: 'qtd*valor', soma: false },
    ] },
    { id: 'b2', ref: 'M2', total: 'M1*2', linhas: [] },
  ] };
  const r = E.calcular(o);
  perto(r.valor('a'), 2000);
  perto(r.valor('b'), 300);
  perto(r.valor('M1'), 2300);
  perto(r.valor('M1.qtd'), 5);
  perto(r.valor('M2'), 4600);
  perto(r.valor('c'), 81);
});

test('renomear troca o nome em todas as fórmulas', () => {
  const o = M.criar('normal');
  const n = E.renomear(o, 'piso_porteiro', 'piso_portaria');
  assert.ok(n >= 3);
  param(o, 'piso_porteiro').nome = 'piso_portaria';
  assert.equal(linha(o, 'porteiro_diurno').valor, 'piso_portaria');
  assert.match(param(o, 'adn_porteiro').formula, /piso_portaria\/horas_mes/);
  const r = E.calcular(o);
  assert.deepEqual(r.problemas, []);
  perto(r.valor('porteiro_diurno'), 3363.42);
});

for (const regime of ['simples', 'normal']) {
  test(`modelo ${regime}: calcula sem erro e sem nomes repetidos`, () => {
    const o = M.criar(regime);
    const r = E.calcular(o);
    assert.deepEqual(r.problemas, []);
    for (const p of o.parametros) assert.equal(r.erro('p:' + p.id), null, `parâmetro ${p.nome}: ${r.erro('p:' + p.id)}`);
    for (const b of o.blocos) for (const l of b.linhas) for (const c of ['qtd', 'valor', 'r']) {
      assert.equal(r.erro(`l:${l.id}:${c}`), null, `${l.nome}.${c}: ${r.erro(`l:${l.id}:${c}`)}`);
    }
    assert.ok(r.valor('total_nota') > r.valor('custo_direto'));
    // tributos por dentro: tributo ÷ valor dos serviços = soma das alíquotas
    perto(r.valor('TRIB_DENTRO') / r.valor('fatura_sem_cbs_ibs'), r.valor('TRIB_DENTRO.valor'), 1e-9);
  });
}

test('modelo Simples, ajustado aos critérios da planilha, reproduz a aba VENDAS ORÇAMENTO PORTARIA + RONDA', () => {
  const o = M.criar('simples');
  linha(o, 'desconto_vt').valor = '0%';          // a aba de vendas não desconta VT
  linha(o, 'sesc_sesi').valor = '5,8%';          // a aba usou 5,8% de terceiros
  linha(o, 'seguros').soma = false;              // a aba não somava o seguro no total
  linha(o, 'inss_retido').valor = '0%';
  param(o, 'aliquota_informada').formula = '14,93%';
  // DAS da planilha: alíquota × (indiretos + lucro + subtotal ÷ 0,9135), sem cálculo por dentro
  linha(o, 'das').formula = 'valor*(custos_indiretos+lucro+custo_direto/0,9135)';
  linha(o, 'fatura_sem_cbs_ibs').formula = 'preco_sem_tributos+TRIB_DENTRO';
  const r = E.calcular(o);
  perto(r.valor('REMUNERACAO'), 7320.072498);       // C16
  perto(r.valor('BENEFICIOS'), 2597.433333);        // E29
  perto(r.valor('INSUMOS'), 295.5);                 // C47
  perto(r.valor('ENC_PREV'), 2693.786679);          // D61
  perto(r.valor('ENC_13'), 834.1544695);            // D68
  perto(r.valor('ENC_MATERNIDADE'), 65.09008465);   // D74
  perto(r.valor('ENC_RESCISAO'), 954.0806812);      // D84
  perto(r.valor('ENC_REPOSICAO'), 1215.682504);     // D96
  perto(r.valor('ENCARGOS'), 5762.794419);          // C111
  perto(r.valor('custo_direto'), 15975.80025);      // C139
  perto(r.valor('lucro'), 4013.919813);             // D142
  perto(r.valor('das'), 3222.246284);               // D119
  perto(r.valor('custo_administrativo'), 501.7399766); // D126
  perto(r.valor('total_nota'), 23796.51866);        // C143 – Total da Fatura
});

test('regime normal: transição da reforma ano a ano', () => {
  const o = M.criar('normal');
  const sim = E.simularAnos(o, [2026, 2027, 2029, 2033], ['pis', 'cofins', 'cbs', 'ibs', 'iss', 'destaque_2026', 'total_nota']);
  const [a26, a27, a29, a33] = sim;
  assert.ok(a26.pis > 0 && a26.cofins > 0 && a26.cbs === 0 && a26.destaque_2026 > 0);
  assert.ok(a27.pis === 0 && a27.cofins === 0 && a27.cbs > 0 && a27.ibs > 0);
  assert.ok(a29.iss > 0 && a29.iss < a27.iss);      // ISS a 90% em 2029
  assert.equal(a33.iss, 0);
  assert.ok(a33.ibs > a29.ibs);
  // CBS 2027 = (8,8% − 0,1 p.p.) × base
  const r = E.calcular(o, { ano: 2027 });
  perto(r.valor('cbs') / r.valor('base_cbs_ibs'), 0.087, 1e-9);
});

test('Simples: CBS/IBS só por fora quando optar pelo regime regular', () => {
  const o = M.criar('simples');
  assert.equal(E.calcular(o).valor('TRIB_FORA'), 0);
  param(o, 'sn_opcao_regular').formula = '1';
  const r = E.calcular(o, { ano: 2027 });
  assert.ok(r.valor('cbs') > 0);
  assert.ok(r.valor('credito_cbs_ibs') < 0);
});

test('nomeLivre gera nomes válidos e únicos', () => {
  const o = M.criar('normal');
  assert.equal(E.nomeLivre(o, 'Porteiro diurno (12x36)'), 'porteiro_diurno_12x36');
  assert.equal(E.nomeLivre(o, 'Lucro'), 'lucro_2');
  assert.equal(E.nomeLivre(o, 'novo bloco', true), 'NOVO_BLOCO');
});

test('erro na origem não se repete nas dependências', () => {
  const o = { parametros: [
    { id: 'a', nome: 'a', formula: 'zzz' }, { id: 'b', nome: 'b', formula: 'a*2' }, { id: 'c', nome: 'c', formula: 'b+1' },
  ], blocos: [] };
  const r = E.calcular(o);
  assert.match(r.erroRaiz('p:a'), /desconhecido/);
  assert.equal(r.erroRaiz('p:b'), null);
  assert.equal(r.erroRaiz('p:c'), null);
  assert.match(r.erro('p:c'), /Depende/);
});
