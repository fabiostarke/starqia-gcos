/*
 * STARQIA.GCOS – Precificação: orçamento simplificado
 *
 * O usuário preenche só três partes:
 *   I   Mão de obra — cargo, salário bruto, quantidade, escala, adicional (%), hora extra (%), outros adicionais
 *   II  Benefícios — vale-transporte (passagem), auxílio-alimentação (valor diário), cesta, seguro de vida, plano de saúde, AGF, PPR (anual), outros
 *   III Insumos — lista livre (mensal ou anual ÷ 12)
 * Encargos, custos indiretos, lucro e tributos são PARÂMETROS ocultos (não aparecem como parâmetros no orçamento).
 *
 * gerar(dados) monta a planilha no formato do motor (PrecEngine): blocos e linhas com fórmulas por nome.
 * A mesma estrutura vira a tela, a impressão e o Excel (com as fórmulas), então os três sempre batem.
 * Alíquotas legais são valores de referência editáveis (nota "confira"), não regra fixa.
 */
(function (global) {
  'use strict';

  let seq = 0;
  const uid = p => (p || 'x') + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

  // número → texto de fórmula do motor (vírgula decimal; nunca notação científica)
  function n(x) {
    const v = Number(x);
    if (!Number.isFinite(v)) return '0';
    let s = v.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
    if (s === '-0') s = '0';
    return s.replace('.', ',');
  }

  const ESCALAS = ['12x36', '5x2', '6x1', '4x3'];
  const nomeEscala = e => 'dias_' + String(e).replace('x', '_');   // dias_12_36 …

  const CONFIRA = 'Valor de referência: confira antes de usar.';

  // ───────────────────────── parâmetros ocultos ─────────────────────────
  // tipo: moeda | pct | num | int | jornada ; reg: regimes onde aparece (padrão: todos)
  // padrao: valor ou { simples, presumido, real }
  const PARAMS = [
    { g: 'Geral', nome: 'ano', desc: 'Ano de faturamento (fase da Reforma Tributária)', tipo: 'int', padrao: 2027 },
    { g: 'Geral', nome: 'dsr_uteis', desc: 'DSR: dias úteis no mês', tipo: 'num', padrao: 25, nota: 'DSR do adicional noturno e das horas extras = valor ÷ dias úteis × domingos e feriados (Lei 605/1949; Súmula 60 do TST).' },
    { g: 'Geral', nome: 'dsr_descanso', desc: 'DSR: domingos e feriados no mês', tipo: 'num', padrao: 5 },
    { g: 'Geral', nome: 'jornada', desc: 'Jornada para cálculo de horas extras (divisor do valor-hora)', tipo: 'jornada', padrao: 192, nota: 'Valor-hora = (salário + adicional) ÷ jornada.' },

    { g: 'Dias trabalhados por escala (mês de 31 dias)', nome: 'dias_12_36', desc: '12x36', tipo: 'num', padrao: 16, nota: 'Usado no vale-transporte: 2 passagens por dia trabalhado.' },
    { g: 'Dias trabalhados por escala (mês de 31 dias)', nome: 'dias_5_2', desc: '5x2', tipo: 'num', padrao: 23 },
    { g: 'Dias trabalhados por escala (mês de 31 dias)', nome: 'dias_6_1', desc: '6x1', tipo: 'num', padrao: 27 },
    { g: 'Dias trabalhados por escala (mês de 31 dias)', nome: 'dias_4_3', desc: '4x3', tipo: 'num', padrao: 18 },

    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'inss', desc: 'INSS patronal (CPP)', tipo: 'pct', padrao: 0.20, nota: 'Simples Anexo IV: CPP fora do DAS (LC 123/2006, art. 18, §5º-C). Anexo III: use 0%.' },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'terceiros', desc: 'Terceiros (SESI/SESC, SENAI/SENAC, INCRA, salário-educação, SEBRAE)', tipo: 'pct', padrao: { simples: 0, presumido: 0.058, real: 0.058 }, nota: 'Optante do Simples é dispensado (LC 123/2006, art. 13, §3º).' },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'fgts', desc: 'FGTS', tipo: 'pct', padrao: 0.08 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'rat', desc: 'RAT × FAP (seguro acidente do trabalho)', tipo: 'pct', padrao: 0.03, nota: 'Confira o grau de risco do CNAE e o FAP da empresa.' },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'decimo_terceiro', desc: '13º salário', tipo: 'pct', padrao: 0.0833 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'maternidade', desc: 'Afastamento maternidade', tipo: 'pct', padrao: 0.0065 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'aviso_indenizado', desc: 'Aviso prévio indenizado', tipo: 'pct', padrao: 0.0833 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'multa_fgts_ind', desc: 'Multa do FGTS sobre aviso indenizado', tipo: 'pct', padrao: 0.04 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'aviso_trabalhado', desc: 'Aviso prévio trabalhado', tipo: 'pct', padrao: 0.0002 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'multa_fgts_trab', desc: 'Multa do FGTS sobre aviso trabalhado', tipo: 'pct', padrao: 0.0001 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'ferias', desc: 'Férias + 1/3 constitucional', tipo: 'pct', padrao: 0.1111 },
    { g: 'Encargos sociais (% sobre a remuneração)', nome: 'ausencias', desc: 'Ausências legais, doença, paternidade e acidente', tipo: 'pct', padrao: 0.0103 },

    { g: 'Custos indiretos e lucro', nome: 'pct_indiretos', desc: 'Custos indiretos (% do custo direto)', tipo: 'pct', padrao: 0.005 },
    { g: 'Custos indiretos e lucro', nome: 'pct_administrativo', desc: 'Custo administrativo (% sobre custo + indiretos + lucro)', tipo: 'pct', padrao: 0.025 },
    { g: 'Custos indiretos e lucro', nome: 'pct_seguros', desc: 'Seguros (% do custo direto)', tipo: 'pct', padrao: 0.008 },
    { g: 'Custos indiretos e lucro', nome: 'contrib_patronal_anual', desc: 'Contribuição sindical patronal (valor anual)', tipo: 'moeda', padrao: 352 },
    { g: 'Custos indiretos e lucro', nome: 'contratos_ativos', desc: 'Contratos ativos (rateio da contribuição patronal)', tipo: 'int', padrao: 10 },
    { g: 'Custos indiretos e lucro', nome: 'pct_lucro', desc: 'Lucro (% sobre custo direto + indiretos)', tipo: 'pct', padrao: 0.25 },

    { g: 'Simples Nacional', reg: ['simples'], nome: 'anexo', desc: 'Anexo do Simples (3 ou 4)', tipo: 'int', padrao: 4 },
    { g: 'Simples Nacional', reg: ['simples'], nome: 'rbt12', desc: 'Receita bruta dos últimos 12 meses (RBT12)', tipo: 'moeda', padrao: 1800000 },
    { g: 'Simples Nacional', reg: ['simples'], nome: 'das_informada', desc: 'Alíquota do DAS: 1 = informada manualmente; 0 = calculada pela receita bruta anual', tipo: 'int', padrao: 0 },
    { g: 'Simples Nacional', reg: ['simples'], nome: 'aliquota_informada', desc: 'Alíquota efetiva do DAS informada (0 = calcular pela tabela)', tipo: 'pct', padrao: 0, nota: 'Use a alíquota efetiva do último PGDAS-D, se preferir.' },
    { g: 'Simples Nacional', reg: ['simples'], nome: 'sn_opcao_regular', desc: 'Recolher CBS/IBS por fora do DAS? (1 = sim, 0 = não)', tipo: 'int', padrao: 0 },
    { g: 'Simples Nacional', reg: ['simples'], calc: true, nome: 'aliq_nominal', desc: 'Alíquota nominal da faixa', tipo: 'pct', formula: 'SE(anexo=3;SE(rbt12<=180000;6%;SE(rbt12<=360000;11,2%;SE(rbt12<=720000;13,5%;SE(rbt12<=1800000;16%;SE(rbt12<=3600000;21%;33%)))));SE(rbt12<=180000;4,5%;SE(rbt12<=360000;9%;SE(rbt12<=720000;10,2%;SE(rbt12<=1800000;14%;SE(rbt12<=3600000;22%;33%))))))' },
    { g: 'Simples Nacional', reg: ['simples'], calc: true, nome: 'parcela_deduzir', desc: 'Parcela a deduzir da faixa', tipo: 'moeda', formula: 'SE(anexo=3;SE(rbt12<=180000;0;SE(rbt12<=360000;9360;SE(rbt12<=720000;17640;SE(rbt12<=1800000;35640;SE(rbt12<=3600000;125640;648000)))));SE(rbt12<=180000;0;SE(rbt12<=360000;8100;SE(rbt12<=720000;12420;SE(rbt12<=1800000;39780;SE(rbt12<=3600000;183780;828000))))))' },
    { g: 'Simples Nacional', reg: ['simples'], calc: true, nome: 'aliquota_simples', desc: 'Alíquota do DAS usada no preço', tipo: 'pct', formula: 'SE(das_informada=1;aliquota_informada;SE(rbt12>0;(rbt12*aliq_nominal-parcela_deduzir)/rbt12;0%))' },

    { g: 'Regime normal', reg: ['presumido', 'real'], nome: 'aliq_iss', desc: 'ISS do município', tipo: 'pct', padrao: 0.05, nota: 'Entre 2% e 5% (LC 116/2003).' },
    { g: 'Regime normal', reg: ['presumido', 'real'], nome: 'irpj_adicional_sim', desc: 'A empresa paga adicional de IRPJ? (1 = sim, 0 = não)', tipo: 'int', padrao: 1, nota: 'Adicional de 10% sobre o lucro presumido da empresa acima de R$ 20 mil/mês (Lei 9.249/1995, art. 3º, § 1º).' },
    { g: 'Regime normal', reg: ['presumido', 'real'], calc: true, nome: 'lucro_real', desc: 'Lucro Real (1) ou Presumido (0)', tipo: 'int' },

    { g: 'Reforma Tributária (CBS e IBS)', nome: 'aliq_ref_cbs', desc: 'Alíquota de referência da CBS', tipo: 'pct', padrao: 0.0349, nota: 'Padrão do escritório: CBS + IBS = 10,5% (LC 214/2025). ' + CONFIRA },
    { g: 'Reforma Tributária (CBS e IBS)', nome: 'aliq_ref_ibs', desc: 'Alíquota de referência do IBS', tipo: 'pct', padrao: 0.0701, nota: 'Padrão do escritório: CBS + IBS = 10,5%. ' + CONFIRA },
    { g: 'Reforma Tributária (CBS e IBS)', nome: 'reducao_aliquota', desc: 'Redução de alíquota do serviço', tipo: 'pct', padrao: 0 },
    { g: 'Reforma Tributária (CBS e IBS)', nome: 'credito_insumos_pct', desc: 'Insumos comprados com crédito de CBS/IBS', tipo: 'pct', padrao: 1, nota: 'Folha e benefícios não geram crédito.' },
    { g: 'Reforma Tributária (CBS e IBS)', calc: true, nome: 'fator_ibs', desc: 'Fase do IBS no ano', tipo: 'pct', formula: 'SE(ano<=2028;0;SE(ano=2029;0,1;SE(ano=2030;0,2;SE(ano=2031;0,3;SE(ano=2032;0,4;1)))))' },
    { g: 'Reforma Tributária (CBS e IBS)', calc: true, nome: 'fator_iss', desc: 'Fase do ISS no ano', tipo: 'pct', formula: 'SE(ano<=2028;1;SE(ano=2029;0,9;SE(ano=2030;0,8;SE(ano=2031;0,7;SE(ano=2032;0,6;0)))))' },
    { g: 'Reforma Tributária (CBS e IBS)', calc: true, nome: 'aliq_cbs_ano', desc: 'CBS no ano', tipo: 'pct', formula: 'SE(ano<=2026;0;SE(ano<=2028;aliq_ref_cbs-0,1%;aliq_ref_cbs))*(1-reducao_aliquota)' },
    { g: 'Reforma Tributária (CBS e IBS)', calc: true, nome: 'aliq_ibs_ano', desc: 'IBS no ano', tipo: 'pct', formula: 'SE(ano<=2026;0;SE(ano<=2028;0,1%;aliq_ref_ibs*fator_ibs))*(1-reducao_aliquota)' },

    { g: 'Retenções na fonte', nome: 'pct_inss_retido', desc: 'INSS retido (cessão de mão de obra)', tipo: 'pct', padrao: 0.11 },
    { g: 'Retenções na fonte', nome: 'pct_iss_retido', desc: 'ISS retido pelo tomador', tipo: 'pct', padrao: 0 },
    { g: 'Retenções na fonte', reg: ['presumido', 'real'], nome: 'pct_irrf', desc: 'IRRF', tipo: 'pct', padrao: 0.01 },
    { g: 'Retenções na fonte', reg: ['presumido', 'real'], calc: true, nome: 'pct_csrf', desc: 'PIS/COFINS/CSLL retidos', tipo: 'pct', formula: 'SE(ano>=2027;1%;4,65%)' },
  ];

  const REGIMES = {
    simples: 'Simples Nacional',
    presumido: 'Lucro Presumido',
    real: 'Lucro Real',
  };
  const doRegime = (p, r) => !p.reg || p.reg.includes(r);
  const padraoDe = (p, r) => (p.padrao && typeof p.padrao === 'object' ? p.padrao[r] : p.padrao);

  function paramsPadrao(regime) {
    const o = {};
    PARAMS.forEach(p => { if (!p.calc && doRegime(p, regime)) o[p.nome] = padraoDe(p, regime); });
    return o;
  }

  const SUGESTOES_INSUMOS = [
    { item: 'Uniforme completo (kit)', per: 'anual' },
    { item: 'EPI (luvas, botas, protetor)', per: 'mensal' },
    { item: 'Rádio comunicador', per: 'anual' },
    { item: 'Lanterna', per: 'anual' },
    { item: 'Celular corporativo', per: 'mensal' },
    { item: 'Material de limpeza', per: 'mensal' },
    { item: 'Exames ocupacionais (ASO)', per: 'mensal' },
    { item: 'PCMSO / PGR (laudos)', per: 'anual' },
    { item: 'Sistema de ponto', per: 'mensal' },
    { item: 'Supervisão / combustível', per: 'mensal' },
    { item: 'Equipamentos (bastão, cadeado, livro)', per: 'anual' },
  ];

  function novoCargo() {
    return { id: uid('c'), cargo: '', salario: 0, qtd: 1, escala: '12x36', adic: { sim: false, pct: 0.3 }, an: { sim: false, pct: 0.2, horas: 8 }, he: { sim: false, pct: 0.5, horas: 0 }, intra: { horas: null }, outros: [] };
  }

  function novo(regime) {
    const agora = new Date().toISOString();
    regime = REGIMES[regime] ? regime : 'simples';
    return {
      versao: 2,
      id: uid('o'),
      criadoEm: agora,
      atualizadoEm: agora,
      nome: 'Novo orçamento',
      regime,
      meta: { empresa: '', cliente: '', servico: '', local: '', data: agora.slice(0, 10), validadeDias: 30, observacoes: '' },
      cargos: [novoCargo()],
      beneficios: { vt: 0, vt_desc_pct: 0.06, va: 0, va_desc_tipo: 'pct', va_desc: 0, cesta: 0, seguro: 0, plano: 0, agf: 0, ppr: 0, outros: [] },
      insumos: [],
      params: paramsPadrao(regime),
    };
  }

  /** Completa um orçamento salvo com campos novos (parâmetros acrescentados depois, etc.). */
  function normalizar(d) {
    d.regime = REGIMES[d.regime] ? d.regime : 'simples';
    d.meta = Object.assign({ empresa: '', cliente: '', servico: '', local: '', data: '', validadeDias: 30, observacoes: '' }, d.meta || {});
    d.cargos = Array.isArray(d.cargos) ? d.cargos : [];
    d.cargos.forEach(c => {
      c.adic = Object.assign({ sim: false, pct: 0 }, c.adic || {});
      c.he = Object.assign({ sim: false, pct: 0.5, horas: 0 }, c.he || {});
      c.an = Object.assign({ sim: false, pct: 0.2, horas: 8 }, c.an || {});          // adicional noturno: horas por noite
      c.intra = Object.assign({ horas: null }, c.intra || {});                       // intrajornada: null = 1 h por dia (plantão) da escala
      c.outros = Array.isArray(c.outros) ? c.outros : [];
      if (!ESCALAS.includes(c.escala)) c.escala = '12x36';
    });
    d.beneficios = Object.assign({ vt: 0, vt_desc_pct: 0.06, va: 0, va_desc_tipo: 'pct', va_desc: 0, cesta: 0, seguro: 0, plano: 0, agf: 0, ppr: 0, outros: [] }, d.beneficios || {});
    d.beneficios.outros = Array.isArray(d.beneficios.outros) ? d.beneficios.outros : [];
    d.insumos = Array.isArray(d.insumos) ? d.insumos : [];
    // orçamentos antigos: alíquota preenchida = modo manual
    // padrão antigo de CBS/IBS (8,8% + 17,7%) → padrão atual (10,5% somados); valores alterados pelo usuário ficam
    if (d.params && d.params.aliq_ref_cbs === 0.088) d.params.aliq_ref_cbs = 0.0349;
    if (d.params && d.params.aliq_ref_ibs === 0.177) d.params.aliq_ref_ibs = 0.0701;
    if (d.params && d.params.das_informada == null) d.params.das_informada = Number(d.params.aliquota_informada) > 0 ? 1 : 0;
    d.params = Object.assign(paramsPadrao(d.regime), d.params || {});
    return d;
  }

  // ───────────────────────── geração da planilha ─────────────────────────
  const L = (id, cod, desc, qtd, valor, formula, o) => Object.assign({
    id, nome: id, cod, desc, qtd: qtd == null ? '' : String(qtd), valor: valor == null ? '' : String(valor),
    formula: formula == null ? '' : String(formula), fmtValor: 'moeda', fmt: 'moeda', soma: true,
  }, o || {});
  const B = (ref, titulo, linhas, o) => Object.assign({ id: ref, ref, titulo, total: '', linhas, colQtd: 'Qtde.', colValor: 'Valor unit.' }, o || {});
  const PCT = { fmtValor: 'pct' };
  const pctTxt = v => n(Math.round(Number(v || 0) * 1e6) / 1e4) + '%';
  const letra = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const rot = s => String(s || '').trim();

  function gerar(dados) {
    const d = normalizar(JSON.parse(JSON.stringify(dados)));
    const r = d.regime;
    const simples = r === 'simples';
    const P = d.params;

    // parâmetros no formato do motor
    const parametros = PARAMS.filter(p => doRegime(p, r)).map(p => {
      let formula;
      if (p.nome === 'lucro_real') formula = r === 'real' ? '1' : '0';
      else if (p.calc) formula = p.formula;
      else formula = n(P[p.nome] != null ? P[p.nome] : padraoDe(p, r));
      return { id: p.nome, nome: p.nome, desc: p.desc, formula, formato: p.tipo === 'pct' ? 'pct' : p.tipo === 'moeda' ? 'moeda' : 'num', grupo: p.g, oculto: !!p.calc };
    });

    // I — mão de obra
    const rem = [];
    const cargos = [];
    d.cargos.forEach((c, i) => { if (rot(c.cargo) || Number(c.salario) || Number(c.qtd)) cargos.push({ c, k: 'c' + (i + 1) }); });
    cargos.forEach(({ c, k }, i) => {
      const nome = rot(c.cargo) || ('Cargo ' + (i + 1));
      const cod = letra(i);
      const marca = { cargo: c.id };
      const Lc = (...a) => { const l = L(...a); l.cargo = c.id; return l; };
      rem.push(L(k, cod, `${nome} (${c.escala})`, n(c.qtd), n(c.salario), 'qtd*valor', Object.assign({ escala: c.escala, principal: true }, marca)));
      const temAdic = c.adic.sim && Number(c.adic.pct);
      if (temAdic) {
        rem.push(Lc(k + '_adic', cod + '.1', `Adicional de ${pctTxt(c.adic.pct)} — ${nome}`, k + '.qtd', k + '.valor*' + pctTxt(c.adic.pct), 'qtd*valor'));
      }
      const base = k + '.valor' + (temAdic ? '+' + k + '_adic.valor' : '');   // valor-hora = (salário + adicional) ÷ jornada
      const dias = nomeEscala(c.escala);
      // adicional noturno: horas por noite × noites da escala no mês (ex.: 8 h × 16 na 12x36) + DSR
      if (c.an.sim && Number(c.an.pct) && Number(c.an.horas)) {
        rem.push(Lc(k + '_an', cod + '.2', `Adicional noturno ${pctTxt(c.an.pct)}: ${n(c.an.horas)} h × noites da escala — ${nome}`, k + '.qtd',
          `(${base})/jornada*${pctTxt(c.an.pct)}*${n(c.an.horas)}*${dias}`, 'qtd*valor'));
        rem.push(Lc(k + '_an_dsr', cod + '.3', `DSR sobre o adicional noturno — ${nome}`, k + '.qtd', `${k}_an.valor/dsr_uteis*dsr_descanso`, 'qtd*valor'));
      }
      if (c.he.sim && Number(c.he.horas)) {
        rem.push(Lc(k + '_he', cod + '.4', `Horas extras: ${n(c.he.horas)} h com ${pctTxt(c.he.pct)} — ${nome}`, k + '.qtd',
          `(${base})/jornada*(1+${pctTxt(c.he.pct)})*${n(c.he.horas)}`, 'qtd*valor'));
        rem.push(Lc(k + '_he_dsr', cod + '.5', `DSR sobre as horas extras — ${nome}`, k + '.qtd', `${k}_he.valor/dsr_uteis*dsr_descanso`, 'qtd*valor'));
      }
      // hora extra 50% intrajornada: padrão 1 h por dia trabalhado (plantão) na escala; horas informadas substituem o padrão
      const hIntra = c.intra.horas == null || c.intra.horas === '' ? dias : n(c.intra.horas);
      if (!(c.intra.horas != null && c.intra.horas !== '' && !Number(c.intra.horas))) {
        rem.push(Lc(k + '_intra', cod + '.6', `Hora extra 50% intrajornada (${c.intra.horas == null || c.intra.horas === '' ? '1 h por dia da escala' : n(c.intra.horas) + ' h/mês'}) — ${nome}`, k + '.qtd',
          `(${base})/jornada*1,5*${hIntra}`, 'qtd*valor'));
      }
      c.outros.filter(o => rot(o.nome) || Number(o.valor)).forEach((o, j) => {
        rem.push(Lc(`${k}_o${j + 1}`, `${cod}.${7 + j}`, `${rot(o.nome) || 'Outro adicional'} — ${nome}`, k + '.qtd', n(o.valor), 'qtd*valor'));
      });
    });
    if (!rem.length) rem.push(L('c1', 'A', 'Cargo (preencha a Parte I)', '0', '0', 'qtd*valor', { principal: true }));

    const somaQtd = cargos.length ? 'SOMA(' + cargos.map(({ k }) => k + '.qtd').join(';') + ')' : '0';
    const diasFunc = cargos.length ? 'SOMA(' + cargos.map(({ c, k }) => k + '.qtd*' + nomeEscala(c.escala)).join(';') + ')' : '0';
    parametros.push({ id: 'funcionarios', nome: 'funcionarios', desc: 'Funcionários no contrato (soma da Parte I)', formula: somaQtd, formato: 'num', grupo: 'Geral', oculto: true });
    parametros.push({ id: 'dias_func', nome: 'dias_func', desc: 'Dias trabalhados no mês (funcionários × dias da escala)', formula: diasFunc, formato: 'num', grupo: 'Geral', oculto: true });

    // II — benefícios (valores por funcionário)
    const b = d.beneficios;
    const ben = [
      L('vale_transporte', 'A', 'Vale-transporte (2 passagens × dias da escala)', '2*dias_func', n(b.vt), 'qtd*valor', { colQtdTxt: 'passagens' }),
      // custeio do empregado: 6% do salário-base, limitado ao VT que ele recebe (Lei 7.418/1985, art. 4º, par. único)
      L('desc_vt', 'A.1', `Desconto do empregado no VT (${pctTxt(b.vt_desc_pct)} do salário, limitado ao VT)`, '', pctTxt(b.vt_desc_pct),
        cargos.length ? '-SOMA(' + cargos.map(({ c, k }) => `${k}.qtd*MIN(valor*${k}.valor;2*vale_transporte.valor*${nomeEscala(c.escala)})`).join(';') + ')' : '0', PCT),
      L('auxilio_alimentacao', 'B', 'Auxílio-alimentação (valor diário × dias da escala)', 'dias_func', n(b.va), 'qtd*valor', { colQtdTxt: 'dias' }),
      b.va_desc_tipo === 'dia'
        ? L('desc_va', 'B.1', 'Desconto do empregado na alimentação (valor por dia, limitado ao auxílio)', 'dias_func', n(b.va_desc), '-MIN(qtd*valor;auxilio_alimentacao)')
        : L('desc_va', 'B.1', `Desconto do empregado na alimentação (${pctTxt(b.va_desc)} do auxílio)`, '', pctTxt(b.va_desc), '-MIN(valor;1)*auxilio_alimentacao', PCT),
      L('cesta_basica', 'C', 'Cesta básica', 'funcionarios', n(b.cesta), 'qtd*valor'),
      L('seguro_vida', 'D', 'Seguro de vida', 'funcionarios', n(b.seguro), 'qtd*valor'),
      L('plano_saude', 'E', 'Plano de saúde', 'funcionarios', n(b.plano), 'qtd*valor'),
      L('agf', 'F', 'AGF / benefício sindical', 'funcionarios', n(b.agf), 'qtd*valor'),
      L('ppr', 'G', 'PPR (valor anual ÷ 12)', 'funcionarios', n(b.ppr) + '/12', 'qtd*valor'),
    ];
    b.outros.filter(o => rot(o.nome) || Number(o.valor)).forEach((o, j) => {
      ben.push(L('ben_o' + (j + 1), letra(7 + j), rot(o.nome) || 'Outro benefício', 'funcionarios', n(o.valor), 'qtd*valor'));
      if (Number(o.desc)) ben.push(L('ben_o' + (j + 1) + '_desc', letra(7 + j) + '.1', 'Desconto do empregado — ' + (rot(o.nome) || 'outro benefício'), 'funcionarios', n(o.desc), '-MIN(qtd*valor;ben_o' + (j + 1) + ')'));
    });

    // III — insumos
    const ins = d.insumos.filter(x => rot(x.item) || Number(x.valor)).map((x, j) => {
      const anual = x.per === 'anual';
      return L('ins' + (j + 1), letra(j), (rot(x.item) || 'Insumo') + (anual ? ' (anual ÷ 12)' : ''), n(x.qtd), anual ? n(x.valor) + '/12' : n(x.valor), 'qtd*valor');
    });
    if (!ins.length) ins.push(L('ins1', 'A', 'Sem insumos', '0', '0', 'qtd*valor'));

    // IV — encargos (base: remuneração)
    const x = 'valor*REMUNERACAO';
    const encPrev = B('ENC_PREV', '4.1 — Encargos previdenciários e FGTS', [
      L('enc_inss', 'A', 'INSS patronal (CPP)', '', 'inss', x, PCT),
      L('enc_terceiros', 'B', 'Terceiros (Sistema S, INCRA, salário-educação)', '', 'terceiros', x, PCT),
      L('enc_fgts', 'C', 'FGTS', '', 'fgts', x, PCT),
      L('enc_rat', 'D', 'RAT × FAP', '', 'rat', x, PCT),
    ], { colQtd: '', colValor: '%' });
    const enc13 = B('ENC_13', '4.2 — 13º salário', [
      L('enc_decimo', 'A', '13º salário', '', 'decimo_terceiro', x, PCT),
      L('enc_13_incid', 'B', 'Incidência do 4.1 sobre o 13º', '', 'ENC_PREV.valor*enc_decimo.valor', x, PCT),
    ], { colQtd: '', colValor: '%' });
    const encResc = B('ENC_RESC', '4.3 — Provisão para rescisão', [
      L('enc_aviso_ind', 'A', 'Aviso prévio indenizado', '', 'aviso_indenizado', x, PCT),
      L('enc_fgts_aviso', 'B', 'FGTS sobre aviso prévio indenizado', '', 'enc_fgts.valor*enc_aviso_ind.valor', x, PCT),
      L('enc_multa_ind', 'C', 'Multa do FGTS sobre aviso indenizado', '', 'multa_fgts_ind', x, PCT),
      L('enc_aviso_trab', 'D', 'Aviso prévio trabalhado', '', 'aviso_trabalhado', x, PCT),
      L('enc_aviso_trab_incid', 'E', 'Incidência do 4.1 sobre aviso trabalhado', '', 'ENC_PREV.valor*enc_aviso_trab.valor', x, PCT),
      L('enc_multa_trab', 'F', 'Multa do FGTS sobre aviso trabalhado', '', 'multa_fgts_trab', x, PCT),
    ], { colQtd: '', colValor: '%' });
    const encRep = B('ENC_REP', '4.4 — Reposição do profissional ausente', [
      L('enc_ferias', 'A', 'Férias + 1/3 constitucional', '', 'ferias', x, PCT),
      L('enc_ausencias', 'B', 'Ausências legais, doença, paternidade e acidente', '', 'ausencias', x, PCT),
      L('enc_maternidade', 'C', 'Afastamento maternidade', '', 'maternidade', x, PCT),
      L('enc_rep_incid', 'D', 'Incidência do 4.1 sobre a reposição', '', 'ENC_PREV.valor*(enc_ferias.valor+enc_ausencias.valor+enc_maternidade.valor)', x, PCT),
    ], { colQtd: '', colValor: '%' });
    const encargos = B('ENCARGOS', 'IV — Encargos sociais e trabalhistas', [
      L('enc_41', '4.1', 'Previdenciários e FGTS', '', 'ENC_PREV.valor', 'ENC_PREV', PCT),
      L('enc_42', '4.2', '13º salário', '', 'ENC_13.valor', 'ENC_13', PCT),
      L('enc_44', '4.3', 'Provisão para rescisão', '', 'ENC_RESC.valor', 'ENC_RESC', PCT),
      L('enc_45', '4.4', 'Reposição do profissional ausente', '', 'ENC_REP.valor', 'ENC_REP', PCT),
    ], { colQtd: '', colValor: '% rem.', resumo: true });

    // V — custos indiretos e lucro
    const ind = [
      L('custos_indiretos', 'A', 'Custos indiretos', '', 'pct_indiretos', 'valor*custo_direto', PCT),
      L('custo_administrativo', 'B', 'Custo administrativo', '', 'pct_administrativo', 'valor*(custo_direto+custos_indiretos+lucro)', PCT),
      L('seguros', 'C', 'Seguros', '', 'pct_seguros', 'valor*custo_direto', PCT),
      L('sindicato_patronal', 'D', 'Contribuição sindical patronal (anual ÷ 12 ÷ contratos)', '', 'contrib_patronal_anual', 'SE(REMUNERACAO>0;valor/12/contratos_ativos;0)'),   // só com mão de obra no contrato
      L('lucro', 'E', 'Lucro', '', 'pct_lucro', 'valor*(custo_direto+custos_indiretos)', PCT),
    ];
    if (!simples) {
      ind.push(L('irpj_csll_real', 'F', 'IRPJ + CSLL sobre o lucro (Lucro Real)', '', 'SE(lucro_real=1;34%;0%)', 'valor*lucro', PCT));
      ind.push(L('credito_pis_cofins', 'G', '(−) Crédito de PIS/COFINS sobre insumos (Lucro Real, até 2026)', '', 'SE(E(lucro_real=1;ano<=2026);9,25%;0%)', '-valor*INSUMOS*credito_insumos_pct', PCT));
    }
    ind.push(L('credito_cbs_ibs', simples ? 'F' : 'H', '(−) Crédito de CBS/IBS sobre insumos', '',
      simples ? 'SE(sn_opcao_regular=1;aliq_cbs_ano+aliq_ibs_ano;0%)' : 'aliq_cbs_ano+aliq_ibs_ano', '-INSUMOS*credito_insumos_pct*valor/(1+valor)', PCT));

    // VI — tributos
    const xd = 'valor*fatura_sem_cbs_ibs';
    const dentro = simples
      ? [L('das', 'A', 'DAS — Simples Nacional (alíquota efetiva)', '', 'aliquota_simples', xd, PCT)]
      : [
        L('pis', 'A', 'PIS (até 2026)', '', 'SE(ano>=2027;0%;SE(lucro_real=1;1,65%;0,65%))', xd, PCT),
        L('cofins', 'B', 'COFINS (até 2026)', '', 'SE(ano>=2027;0%;SE(lucro_real=1;7,6%;3%))', xd, PCT),
        L('irpj', 'C', 'IRPJ (presumido 32% × 15%)', '', 'SE(lucro_real=1;0%;4,8%)', xd, PCT),
        L('irpj_adicional', 'D', 'Adicional de IRPJ', '', 'SE(lucro_real=1;0%;SE(irpj_adicional_sim=1;3,2%;0%))', xd, PCT),
        L('csll', 'E', 'CSLL (presumido 32% × 9%)', '', 'SE(lucro_real=1;0%;2,88%)', xd, PCT),
        L('iss', 'F', 'ISS', '', 'aliq_iss*fator_iss', xd, PCT),
      ];
    const xf = 'valor*base_cbs_ibs';
    const fora = [
      L('cbs', 'A', 'CBS (federal)', '', simples ? 'SE(sn_opcao_regular=1;aliq_cbs_ano;0%)' : 'aliq_cbs_ano', xf, PCT),
      L('ibs', 'B', 'IBS (estados e municípios)', '', simples ? 'SE(sn_opcao_regular=1;aliq_ibs_ano;0%)' : 'aliq_ibs_ano', xf, PCT),
    ];

    const resumo = [
      L('custo_direto', 'A', 'Custo direto (I a IV)', '', '', 'REMUNERACAO+BENEFICIOS+INSUMOS+ENCARGOS', { soma: false }),
      L('preco_sem_tributos', 'B', 'Custo direto + custos indiretos e lucro', '', '', 'custo_direto+INDIRETOS', { soma: false }),
      L('fatura_sem_cbs_ibs', 'C', 'Valor dos serviços (com tributos por dentro)', '', '', 'preco_sem_tributos/(1-TRIB_DENTRO.valor)', { soma: false }),
      L('base_cbs_ibs', 'D', 'Base da CBS/IBS', '', '', simples ? 'fatura_sem_cbs_ibs' : 'fatura_sem_cbs_ibs-iss-pis-cofins', { soma: false }),
      L('total_nota', 'E', 'VALOR TOTAL MENSAL DA NOTA', '', '', 'fatura_sem_cbs_ibs+TRIB_FORA', { soma: false, destaque: true }),
      L('valor_anual', 'F', 'Valor anual (12 meses)', '', '', 'total_nota*12', { soma: false }),
      L('valor_liquido', 'G', 'Valor líquido a receber (após retenções)', '', '', 'total_nota-RETENCOES', { soma: false }),
    ];
    const ret = [
      L('inss_retido', 'A', 'INSS retido (11%)', '', 'pct_inss_retido', xd, PCT),
      L('iss_retido', 'B', 'ISS retido', '', 'pct_iss_retido', xd, PCT),
    ];
    if (!simples) {
      ret.push(L('irrf', 'C', 'IRRF', '', 'pct_irrf', xd, PCT));
      ret.push(L('csrf', 'D', 'PIS/COFINS/CSLL retidos', '', 'pct_csrf', xd, PCT));
    }

    return {
      versao: 1,
      regime: r,
      parametros,
      blocos: [
        B('REMUNERACAO', 'I — Mão de obra (remuneração)', rem, { colValor: 'Salário / unit.', resumo: true }),
        B('BENEFICIOS', 'II — Benefícios', ben, { resumo: true }),
        B('INSUMOS', 'III — Insumos', ins, { resumo: true }),
        encPrev, enc13, encResc, encRep, encargos,
        B('INDIRETOS', 'V — Custos indiretos e lucro', ind, { colQtd: '', colValor: '% / valor', resumo: true }),
        B('TRIB_DENTRO', 'VI — Tributos sobre o faturamento', dentro, { colQtd: '', colValor: 'Alíquota', resumo: true }),
        B('TRIB_FORA', 'CBS e IBS (por fora)', fora, { colQtd: '', colValor: 'Alíquota', resumo: true }),
        B('RESUMO', 'Resumo do preço', resumo, { colQtd: '', colValor: '', total: 'total_nota' }),
        B('RETENCOES', 'Retenções na fonte', ret, { colQtd: '', colValor: '%' }),
      ],
      principal: 'total_nota',
    };
  }

  const api = { PARAMS, REGIMES, ESCALAS, SUGESTOES_INSUMOS, novo, novoCargo, normalizar, gerar, paramsPadrao, doRegime, n, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PrecOrcamento = api;
})(typeof window !== 'undefined' ? window : globalThis);
