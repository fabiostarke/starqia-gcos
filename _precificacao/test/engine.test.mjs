// Testes do motor de fórmulas: node --test _precificacao/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../src/engine.js');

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
