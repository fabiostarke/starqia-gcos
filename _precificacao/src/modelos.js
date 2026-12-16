/*
 * STARQIA.GCOS – Precificação: modelos iniciais
 *
 * Dois modelos, ambos 100% editáveis depois de criados:
 *   - Simples Nacional (Anexo IV por padrão: vigilância, limpeza, conservação)
 *   - Regime normal (Lucro Presumido; Lucro Real por parâmetro)
 *
 * Estrutura da planilha "MODELO ORÇAMENTO PORTARIA E RONDA" (Módulos 1 a 5 +
 * retenções), ampliada com descontos de benefícios, créditos, tributos por
 * dentro e por fora e a transição da Reforma Tributária (EC 132/2023 e
 * LC 214/2025): CBS e IBS ano a ano, de 2026 a 2033.
 *
 * Alíquotas e tabelas legais vêm como PARÂMETROS com nota de fonte: confira e
 * ajuste antes de usar numa proposta. Nada aqui é regra fixa.
 */
(function (global) {
  'use strict';

  let seq = 0;
  const uid = p => (p || 'x') + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

  const P = (nome, desc, formula, formato, nota) => ({ id: uid('p'), nome, desc, formula: String(formula), formato: formato || 'num', nota: nota || '' });
  const G = (titulo, itens) => ({ grupo: titulo, itens });
  const L = (cod, desc, nome, qtd, valor, formula, o) => Object.assign({
    id: uid('l'), cod, desc, nome, qtd: qtd == null ? '' : String(qtd), valor: valor == null ? '' : String(valor),
    formula: formula == null ? '' : String(formula), fmtValor: 'moeda', fmt: 'moeda', soma: true, destaque: false, nota: '',
  }, o || {});
  const B = (ref, titulo, o, linhas) => Object.assign({
    id: uid('b'), ref, titulo, descricao: '', colQtd: 'Qtde.', colValor: 'Valor (R$)', total: '', resumo: false, semTotal: false, aberto: true, linhas,
  }, o || {});

  const PCT = { fmtValor: 'pct' };
  const NUM = { fmtValor: 'num' };
  const CARGOS = 'porteiro_diurno;porteiro_noturno;ronda_diurno;ronda_noturno;limpeza';
  const CONFIRA = 'Confira antes de usar: valor de referência, pode mudar.';

  // ───────────────────────── parâmetros ─────────────────────────
  function parametrosComuns() {
    return [
      G('Geral', [
        P('ano', 'Ano de faturamento (define a fase da Reforma Tributária)', 2027, 'num', 'Mude para ver o preço em cada ano da transição; a tabela "Transição ano a ano" mostra todos.'),
        P('postos', 'Postos de serviço (ex.: 1 posto 24h 12x36 = 4 funcionários)', 1, 'num'),
        P('funcionarios', 'Funcionários no contrato', 'porteiro_diurno.qtd+porteiro_noturno.qtd+ronda_diurno.qtd+ronda_noturno.qtd+limpeza.qtd', 'num', 'Soma das quantidades dos cargos do Módulo 1.'),
      ]),
      G('Pisos e jornada (CCT)', [
        P('piso_porteiro', 'Piso salarial — porteiro', '1.681,71', 'moeda', 'Atualize pelo piso da convenção coletiva vigente.'),
        P('piso_ronda', 'Piso salarial — ronda / vigilante', '1.761,93', 'moeda', 'Atualize pelo piso da convenção coletiva vigente.'),
        P('piso_limpeza', 'Piso salarial — limpeza', '1.384,65', 'moeda', 'Atualize pelo piso da convenção coletiva vigente.'),
        P('salario_minimo', 'Salário mínimo (base da insalubridade)', '1.621,00', 'moeda', CONFIRA),
        P('horas_mes', 'Horas mensais (divisor)', 220, 'num'),
        P('pct_adic_noturno', 'Adicional noturno', '20%', 'pct', 'CLT, art. 73 (mínimo 20%); a CCT pode prever mais.'),
        P('horas_noturnas', 'Horas noturnas por mês (12x36 noturno)', 105, 'num', 'Valor da planilha original.'),
        P('dsr_dias', 'Dias de DSR sobre o adicional noturno (por 26 dias)', '3,5', 'num', 'Valor da planilha original.'),
        P('adn_porteiro', 'Adicional noturno com DSR — porteiro (por funcionário)', 'piso_porteiro/horas_mes*pct_adic_noturno*horas_noturnas*(1+dsr_dias/26)', 'moeda', 'Mesma conta da planilha: (piso/220×20%×105) + DSR.'),
        P('adn_ronda', 'Adicional noturno com DSR — ronda (por funcionário)', 'piso_ronda/horas_mes*pct_adic_noturno*horas_noturnas*(1+dsr_dias/26)', 'moeda'),
        P('ft_porteiro', 'Diária de folguista (FT) com DSR — porteiro', 'piso_porteiro/horas_mes*12*2+26*dsr_dias', 'moeda', 'Cálculo "FT c/ DSR" da planilha original.'),
        P('ft_ronda', 'Diária de folguista (FT) com DSR — ronda', 'piso_ronda/horas_mes*12*2+26*dsr_dias', 'moeda'),
        P('dias_trabalhados', 'Dias trabalhados no mês (12x36 ≈ 15 a 16)', 16, 'num'),
      ]),
      G('Benefícios', [
        P('tarifa_vt', 'Tarifa média de transporte', '4,20', 'moeda'),
        P('viagens_vt', 'Viagens por dia', 2, 'num'),
        P('va_dia', 'Vale-alimentação por dia trabalhado', '20,61', 'moeda'),
      ]),
      G('Custos da empresa', [
        P('contrib_patronal_anual', 'Contribuição sindical / assistencial patronal (anual)', 352, 'moeda'),
        P('contratos_ativos', 'Contratos ativos (rateio da contribuição patronal)', 10, 'num'),
      ]),
    ];
  }

  function parametrosReforma(regime) {
    const itens = [
      P('aliq_ref_cbs', 'Alíquota de referência da CBS', '8,8%', 'pct', 'Estimativa: a alíquota de referência é fixada por resolução do Senado (LC 214/2025). ' + CONFIRA),
      P('aliq_ref_ibs', 'Alíquota de referência do IBS (estadual + municipal)', '17,7%', 'pct', 'Estimativa. ' + CONFIRA),
      P('reducao_aliquota', 'Redução de alíquota do serviço', '0%', 'pct', 'Vigilância, portaria e limpeza não estão entre os serviços com redução na LC 214/2025. ' + CONFIRA),
      P('fator_ibs', 'Fase do IBS no ano (fração da alíquota cheia)', 'SE(ano<=2028;0;SE(ano=2029;0,1;SE(ano=2030;0,2;SE(ano=2031;0,3;SE(ano=2032;0,4;1)))))', 'pct', '2029: 10%, 2030: 20%, 2031: 30%, 2032: 40%, 2033: integral (EC 132/2023).'),
      P('fator_iss', 'Fase do ISS no ano (fração da alíquota atual)', 'SE(ano<=2028;1;SE(ano=2029;0,9;SE(ano=2030;0,8;SE(ano=2031;0,7;SE(ano=2032;0,6;0)))))', 'pct', 'O ISS cai na mesma proporção em que o IBS sobe; extinto em 2033.'),
      P('aliq_cbs_ano', 'CBS cobrada no ano', 'SE(ano<=2026;0;SE(ano<=2028;aliq_ref_cbs-0,1%;aliq_ref_cbs))*(1-reducao_aliquota)', 'pct', '2026: só destaque de teste (0,9%), compensado com PIS/COFINS. 2027–2028: referência menos 0,1 ponto. PIS e COFINS acabam em 2027.'),
      P('aliq_ibs_ano', 'IBS cobrado no ano', 'SE(ano<=2026;0;SE(ano<=2028;0,1%;aliq_ref_ibs*fator_ibs))*(1-reducao_aliquota)', 'pct', '2027–2028: 0,1% (teste). A partir de 2029 sobe pela fase do IBS.'),
      P('credito_insumos_pct', 'Parte dos insumos comprada de fornecedores do regime regular (gera crédito)', '100%', 'pct', 'Folha de salários e benefícios pagos ao empregado não geram crédito de CBS/IBS.'),
      P('split_payment', 'Split payment ativo? (1 = sim, 0 = não)', 0, 'num', 'Com split payment, a CBS/IBS é separada no pagamento e não entra no caixa. Implantação gradual: confira.'),
    ];
    if (regime === 'simples') {
      itens.push(P('sn_opcao_regular', 'Optar por recolher CBS/IBS por fora do DAS? (1 = sim, 0 = não)', 0, 'num',
        'A partir de 2027 o optante pode apurar CBS/IBS no regime regular para dar crédito integral ao cliente. Ao optar, reduza a alíquota do DAS (parcelas de PIS/COFINS/ISS).'));
    }
    return G('Reforma Tributária — CBS e IBS', itens);
  }

  function parametrosRegime(regime) {
    if (regime === 'simples') {
      return G('Simples Nacional', [
        P('anexo', 'Anexo do Simples (3 ou 4)', 4, 'num', 'Vigilância, limpeza e conservação: Anexo IV, com a contribuição patronal (CPP) fora do DAS (LC 123/2006, art. 18, §5º-C).'),
        P('rbt12', 'Receita bruta dos últimos 12 meses (RBT12)', '1.800.000,00', 'moeda'),
        P('aliq_nominal', 'Alíquota nominal da faixa', 'SE(anexo=3;SE(rbt12<=180000;6%;SE(rbt12<=360000;11,2%;SE(rbt12<=720000;13,5%;SE(rbt12<=1800000;16%;SE(rbt12<=3600000;21%;33%)))));SE(rbt12<=180000;4,5%;SE(rbt12<=360000;9%;SE(rbt12<=720000;10,2%;SE(rbt12<=1800000;14%;SE(rbt12<=3600000;22%;33%))))))', 'pct', 'Tabelas dos Anexos III e IV da LC 123/2006. ' + CONFIRA),
        P('parcela_deduzir', 'Parcela a deduzir da faixa', 'SE(anexo=3;SE(rbt12<=180000;0;SE(rbt12<=360000;9360;SE(rbt12<=720000;17640;SE(rbt12<=1800000;35640;SE(rbt12<=3600000;125640;648000)))));SE(rbt12<=180000;0;SE(rbt12<=360000;8100;SE(rbt12<=720000;12420;SE(rbt12<=1800000;39780;SE(rbt12<=3600000;183780;828000))))))', 'moeda'),
        P('aliquota_tabela', 'Alíquota efetiva pela tabela', '(rbt12*aliq_nominal-parcela_deduzir)/rbt12', 'pct', '(RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12.'),
        P('aliquota_informada', 'Alíquota efetiva informada (0 = usar a tabela)', '0%', 'pct', 'Use a alíquota efetiva real do último PGDAS-D, se preferir.'),
        P('aliquota_simples', 'Alíquota do DAS usada no preço', 'SE(aliquota_informada>0;aliquota_informada;aliquota_tabela)', 'pct'),
      ]);
    }
    return G('Regime normal', [
      P('lucro_real', 'Lucro Real? (1 = Real, 0 = Presumido)', 0, 'num', 'Presumido: PIS/COFINS cumulativos e IRPJ/CSLL sobre a receita. Real: PIS/COFINS não cumulativos (com créditos) e IRPJ/CSLL sobre o lucro.'),
      P('aliq_iss', 'Alíquota do ISS do município', '5%', 'pct', 'Entre 2% e 5% (LC 116/2003). Confira a do município onde o serviço é prestado.'),
    ]);
  }

  // ───────────────────────── blocos ─────────────────────────
  function moduloRemuneracao() {
    return B('REMUNERACAO', 'Módulo 1 — Composição da remuneração', { resumo: true, colQtd: 'Qtde.', colValor: 'Salário unit.' }, [
      L('A', 'Porteiro diurno (12x36)', 'porteiro_diurno', 2, 'piso_porteiro', 'qtd*valor'),
      L('B', 'Porteiro noturno (12x36) — com adicional noturno', 'porteiro_noturno', 2, 'piso_porteiro+adn_porteiro', 'qtd*valor'),
      L('C', 'Ronda diurno (12x36)', 'ronda_diurno', 0, 'piso_ronda', 'qtd*valor'),
      L('D', 'Ronda noturno (12x36) — com adicional noturno', 'ronda_noturno', 0, 'piso_ronda+adn_ronda', 'qtd*valor'),
      L('E', 'Auxiliar de limpeza (44h)', 'limpeza', 0, 'piso_limpeza', 'qtd*valor'),
      L('F', 'Adicional de periculosidade (qtde. de funcionários × % × piso)', 'periculosidade', 0, '30%', 'qtd*valor*piso_ronda', Object.assign({ nota: 'Vigilância armada / atividades perigosas (CLT, art. 193). Troque o piso na fórmula se for outro cargo.' }, PCT)),
      L('G', 'Adicional de insalubridade (qtde. × % × salário mínimo)', 'insalubridade', 0, '20%', 'qtd*valor*salario_minimo', Object.assign({ nota: '10%, 20% ou 40% conforme o grau (NR-15). Limpeza de banheiros de uso coletivo costuma ser grau máximo.' }, PCT)),
      L('H', 'Horas extras / folguista (FT)', 'hora_extra_ft', 1, '228,96', 'qtd*valor', { nota: 'Cobertura de folgas e faltas. Pode usar as diárias ft_porteiro / ft_ronda: qtd = nº de diárias, valor = ft_porteiro.' }),
      L('I', 'Gratificação / função', 'gratificacao', 0, 100, 'qtd*valor'),
      L('J', 'Feriados trabalhados (quando a CCT exige pagamento)', 'feriados', 0, 0, 'qtd*valor'),
      L('K', 'Outras verbas salariais', 'outras_verbas', 0, 0, 'qtd*valor'),
    ]);
  }

  function moduloBeneficios() {
    return B('BENEFICIOS', 'Módulo 2 — Benefícios mensais e diários', { resumo: true, colQtd: 'Qtde.', colValor: 'Valor unit.' }, [
      L('A', 'Vale-transporte', 'vale_transporte', 'funcionarios', 'tarifa_vt*viagens_vt*dias_trabalhados', 'qtd*valor'),
      L('A.1', '(−) Desconto do vale-transporte (até 6% do salário)', 'desconto_vt', '', '6%', '-MIN(valor*SOMA(' + CARGOS + ');vale_transporte)', Object.assign({ nota: 'Lei 7.418/1985. Coloque 0% para precificar sem o desconto (critério da planilha de vendas).' }, PCT)),
      L('B', 'Vale-alimentação / refeição', 'vale_alimentacao', 'funcionarios', 'va_dia*dias_trabalhados', 'qtd*valor'),
      L('B.1', '(−) Desconto do vale-alimentação (PAT, até 20%)', 'desconto_va', '', '0%', '-valor*vale_alimentacao', PCT),
      L('C', 'Cesta básica', 'cesta_basica', 'funcionarios', '123,82', 'qtd*valor'),
      L('D', 'Seguro de vida, invalidez e funeral', 'seguro_vida', 'funcionarios', 0, 'qtd*valor', { nota: 'Normalmente obrigatório pela CCT.' }),
      L('E', 'Benefício social familiar (CCT)', 'beneficio_social', 'funcionarios', '13,67', 'qtd*valor'),
      L('F', 'Assistência odontológica', 'odonto', 'funcionarios', '23,50', 'qtd*valor'),
      L('G', 'Plano de saúde', 'plano_saude', 'funcionarios', 0, 'qtd*valor'),
      L('H', 'PPR / PLR (valor anual por funcionário ÷ 12)', 'ppr', 'funcionarios', '290,50', 'qtd*valor/12'),
      L('I', 'Outros benefícios', 'outros_beneficios', 'funcionarios', 0, 'qtd*valor'),
    ]);
  }

  function moduloInsumos() {
    return B('INSUMOS', 'Módulo 3 — Insumos diversos (uniformes, materiais, equipamentos e outros)', { resumo: true, colQtd: 'Qtde.', colValor: 'Valor unit.' }, [
      L('A', 'Uniformes — portaria (kit anual ÷ 12)', 'uniforme_portaria', 'porteiro_diurno.qtd+porteiro_noturno.qtd', 300, 'qtd*valor/12'),
      L('B', 'Uniformes — ronda (kit anual ÷ 12)', 'uniforme_ronda', 'ronda_diurno.qtd+ronda_noturno.qtd', '293,40', 'qtd*valor/12'),
      L('C', 'Uniformes — limpeza (kit anual ÷ 12)', 'uniforme_limpeza', 'limpeza.qtd', 170, 'qtd*valor/12'),
      L('D', 'EPI (mensal)', 'epi', 'limpeza.qtd', 9, 'qtd*valor'),
      L('E', 'Material de limpeza / consumo (mensal)', 'material_consumo', 0, 0, 'qtd*valor'),
      L('F', 'Equipamentos — rádio HT, bastão, lanterna (anual ÷ 12)', 'equipamentos', 1, 100, 'qtd*valor/12'),
      L('G', 'Exames ocupacionais (ASO) — rateio mensal', 'aso', 'funcionarios', 2, 'qtd*valor'),
      L('H', 'PCMSO / PGR — laudos (anual ÷ 12)', 'pcmso_pgr', 1, 470, 'qtd*valor/12'),
      L('I', 'Processamento da folha (RH/DP)', 'folha_rh', 'funcionarios', 10, 'qtd*valor'),
      L('J', 'Sistema de ponto eletrônico', 'ponto', 0, 0, 'qtd*valor'),
      L('K', 'Supervisão / combustível', 'supervisao', 1, 100, 'qtd*valor'),
      L('L', 'Manutenção de veículo (quando há ronda motorizada)', 'manutencao_veiculo', 'SE(ronda_diurno.qtd+ronda_noturno.qtd>1;1;0)', 100, 'qtd*valor'),
      L('M', 'Outros insumos', 'outros_insumos', 0, 0, 'qtd*valor'),
    ]);
  }

  function modulosEncargos(regime) {
    const s = regime === 'simples';
    const x = 'valor*REMUNERACAO';
    const t = (cod, desc, nome, pctSimples, pctNormal, nota) => L(cod, desc, nome, '', s ? pctSimples : pctNormal, x, Object.assign({ nota: nota || '' }, PCT));
    const notaTerceiros = s ? 'Optante do Simples é dispensado das contribuições a terceiros (LC 123/2006, art. 13, §3º).' : '';
    return [
      B('ENC_PREV', '4.1 — Encargos previdenciários, FGTS e outras contribuições', { colQtd: '', colValor: '%' }, [
        t('A', 'INSS patronal (CPP)', 'inss', 'SE(anexo=4;20%;0%)', '20%', s ? 'Anexo IV: CPP fora do DAS. Anexo III: já incluída no DAS.' : 'Lei 8.212/1991, art. 22, I.'),
        t('B', 'SESI ou SESC', 'sesc_sesi', '0%', '1,5%', notaTerceiros),
        t('C', 'SENAI ou SENAC', 'senac_senai', '0%', '1%', notaTerceiros),
        t('D', 'INCRA', 'incra', '0%', '0,2%', notaTerceiros),
        t('E', 'Salário-educação', 'salario_educacao', '0%', '2,5%', notaTerceiros),
        t('F', 'SEBRAE', 'sebrae', '0%', '0,6%', notaTerceiros),
        t('G', 'FGTS', 'fgts', '8%', '8%', 'Lei 8.036/1990.'),
        t('H', 'Seguro acidente do trabalho (RAT × FAP)', 'rat_fap', 'SE(anexo=4;3%;0%)', '3%', 'Confira o grau de risco do CNAE e o FAP da empresa.'),
      ]),
      B('ENC_13', '4.2 — 13º salário', { colQtd: '', colValor: '%' }, [
        L('A', '13º salário', 'decimo_terceiro', '', '8,33%', x, PCT),
        L('B', 'Incidência do 4.1 sobre o 13º', 'incid_13', '', 'ENC_PREV.valor*decimo_terceiro.valor', x, PCT),
      ]),
      B('ENC_MATERNIDADE', '4.3 — Afastamento maternidade', { colQtd: '', colValor: '%' }, [
        L('A', 'Afastamento maternidade', 'maternidade', '', '0,65%', x, PCT),
        L('B', 'Incidência do 4.1 sobre afastamento maternidade', 'incid_maternidade', '', 'ENC_PREV.valor*maternidade.valor', x, PCT),
      ]),
      B('ENC_RESCISAO', '4.4 — Provisão para rescisão', { colQtd: '', colValor: '%' }, [
        L('A', 'Aviso prévio indenizado', 'aviso_indenizado', '', '8,33%', x, PCT),
        L('B', 'Incidência do FGTS sobre aviso prévio indenizado', 'fgts_aviso_ind', '', 'fgts.valor*aviso_indenizado.valor', x, PCT),
        L('C', 'Multa do FGTS e contribuição social sobre aviso indenizado', 'multa_fgts_ind', '', '4%', x, PCT),
        L('D', 'Aviso prévio trabalhado', 'aviso_trabalhado', '', '0,02%', x, PCT),
        L('E', 'Incidência do 4.1 sobre aviso prévio trabalhado', 'incid_aviso_trab', '', 'ENC_PREV.valor*aviso_trabalhado.valor', x, PCT),
        L('F', 'Multa do FGTS e contribuição social sobre aviso trabalhado', 'multa_fgts_trab', '', '0,01%', x, PCT),
      ]),
      B('ENC_REPOSICAO', '4.5 — Custo de reposição do profissional ausente', { colQtd: '', colValor: '%' }, [
        L('A', 'Férias e terço constitucional', 'ferias', '', '11,11%', x, PCT),
        L('B', 'Ausência por doença', 'ausencia_doenca', '', '0%', x, PCT),
        L('C', 'Licença-paternidade', 'paternidade', '', '0,01%', x, PCT),
        L('D', 'Ausências legais', 'ausencias_legais', '', '1%', x, PCT),
        L('E', 'Ausência por acidente de trabalho', 'ausencia_acidente', '', '0,02%', x, PCT),
        L('F', 'Outras ausências', 'outras_ausencias', '', '0%', x, PCT),
        L('G', 'Incidência do 4.1 sobre o custo de reposição', 'incid_reposicao', '', 'ENC_PREV.valor*SOMA(ferias.valor;ausencia_doenca.valor;paternidade.valor;ausencias_legais.valor;ausencia_acidente.valor;outras_ausencias.valor)', x, PCT),
      ]),
      B('ENCARGOS', 'Módulo 4 — Encargos sociais e trabalhistas (quadro-resumo)', { resumo: true, colQtd: '', colValor: '' }, [
        L('4.1', 'Encargos previdenciários, FGTS e outras contribuições', 'enc_41', '', '', 'ENC_PREV'),
        L('4.2', '13º salário', 'enc_42', '', '', 'ENC_13'),
        L('4.3', 'Afastamento maternidade', 'enc_43', '', '', 'ENC_MATERNIDADE'),
        L('4.4', 'Provisão para rescisão', 'enc_44', '', '', 'ENC_RESCISAO'),
        L('4.5', 'Custo de reposição do profissional ausente', 'enc_45', '', '', 'ENC_REPOSICAO'),
        L('4.6', 'Outros encargos', 'enc_46', '', '', '0'),
      ]),
    ];
  }

  function moduloIndiretos(regime) {
    const s = regime === 'simples';
    const linhas = [
      L('A', 'Custos indiretos', 'custos_indiretos', '', '0,5%', 'valor*custo_direto', PCT),
      L('B', 'Custo administrativo', 'custo_administrativo', '', '2,5%', 'valor*(custo_direto+custos_indiretos+lucro)', PCT),
      L('C', 'Seguros (veículos / responsabilidade civil)', 'seguros', '', '0,8%', 'valor*custo_direto', Object.assign({ nota: 'Na planilha original este item era calculado mas não entrava no total. Aqui entra; desmarque Σ para voltar ao critério antigo.' }, PCT)),
      L('D', 'Contribuição sindical / assistencial patronal (anual ÷ 12 ÷ contratos)', 'sindicato_patronal', '', 'contrib_patronal_anual', 'valor/12/contratos_ativos'),
      L('E', 'Lucro', 'lucro', '', '25%', 'valor*(custo_direto+custos_indiretos)', Object.assign({ nota: 'Mesma base da planilha: % sobre (custo direto + custos indiretos).' }, PCT)),
    ];
    if (!s) {
      linhas.push(
        L('F', 'IRPJ + CSLL sobre o lucro (só Lucro Real)', 'irpj_csll_real', '', 'SE(lucro_real=1;34%;0%)', 'valor*lucro', Object.assign({ nota: 'IRPJ 15% + adicional 10% + CSLL 9% sobre o lucro tributável (aproximação).' }, PCT)),
        L('G', '(−) Crédito de PIS/COFINS sobre insumos (Lucro Real, até 2026)', 'credito_pis_cofins', '', 'SE(E(lucro_real=1;ano<=2026);9,25%;0%)', '-valor*INSUMOS*credito_insumos_pct', Object.assign({ nota: 'Uniformes, EPI e materiais aplicados no serviço (Lei 10.833/2003, art. 3º).' }, PCT)),
      );
    }
    linhas.push(L(s ? 'F' : 'H', '(−) Crédito de CBS/IBS sobre insumos', 'credito_cbs_ibs', '', s ? 'SE(sn_opcao_regular=1;aliq_cbs_ano+aliq_ibs_ano;0%)' : 'aliq_cbs_ano+aliq_ibs_ano',
      '-INSUMOS*credito_insumos_pct*valor/(1+valor)', Object.assign({
        nota: s ? 'Só existe se a empresa optar por recolher CBS/IBS por fora do DAS.' : 'Crédito do imposto embutido nas compras de insumos. Folha e benefícios não geram crédito.',
      }, PCT)));
    return B('INDIRETOS', 'Módulo 5 — Custos indiretos e lucro', { resumo: true, colQtd: '', colValor: '% / Valor' }, linhas);
  }

  function moduloTributosDentro(regime) {
    const x = 'valor*fatura_sem_cbs_ibs';
    if (regime === 'simples') {
      return B('TRIB_DENTRO', 'Tributos sobre o faturamento — por dentro', { resumo: true, colQtd: '', colValor: 'Alíquota', descricao: 'Calculados sobre o valor dos serviços (incluídos no preço).' }, [
        L('A', 'DAS — Simples Nacional (alíquota efetiva)', 'das', '', 'aliquota_simples', x, Object.assign({ nota: 'Até 2026 inclui PIS/COFINS/ISS; a partir de 2027 inclui CBS/IBS no lugar deles (salvo opção pelo regime regular).' }, PCT)),
      ]);
    }
    return B('TRIB_DENTRO', 'Tributos sobre o faturamento — por dentro', { resumo: true, colQtd: '', colValor: 'Alíquota', descricao: 'Calculados sobre o valor dos serviços (incluídos no preço).' }, [
      L('A', 'PIS', 'pis', '', 'SE(ano>=2027;0%;SE(lucro_real=1;1,65%;0,65%))', x, Object.assign({ nota: 'Extinto em 2027 (substituído pela CBS).' }, PCT)),
      L('B', 'COFINS', 'cofins', '', 'SE(ano>=2027;0%;SE(lucro_real=1;7,6%;3%))', x, Object.assign({ nota: 'Extinta em 2027 (substituída pela CBS).' }, PCT)),
      L('C', 'IRPJ (Lucro Presumido: 32% × 15%)', 'irpj', '', 'SE(lucro_real=1;0%;4,8%)', x, PCT),
      L('D', 'Adicional de IRPJ (10% sobre a presunção acima de R$ 20 mil/mês)', 'irpj_adicional', '', 'SE(lucro_real=1;0%;3,2%)', x, Object.assign({ nota: 'Supõe que a empresa já passa do limite mensal; se não passa, use 0%.' }, PCT)),
      L('E', 'CSLL (Lucro Presumido: 32% × 9%)', 'csll', '', 'SE(lucro_real=1;0%;2,88%)', x, PCT),
      L('F', 'ISS (reduz na transição; extinto em 2033)', 'iss', '', 'aliq_iss*fator_iss', x, PCT),
    ]);
  }

  function moduloTributosFora(regime) {
    const s = regime === 'simples';
    const x = 'valor*base_cbs_ibs';
    const linhas = [
      L('A', 'CBS — Contribuição sobre Bens e Serviços (federal)', 'cbs', '', s ? 'SE(sn_opcao_regular=1;aliq_cbs_ano;0%)' : 'aliq_cbs_ano', x, PCT),
      L('B', 'IBS — Imposto sobre Bens e Serviços (estados e municípios)', 'ibs', '', s ? 'SE(sn_opcao_regular=1;aliq_ibs_ano;0%)' : 'aliq_ibs_ano', x, PCT),
    ];
    if (!s) {
      linhas.push(L('C', 'Destaque de teste em 2026 (CBS 0,9% + IBS 0,1%) — informativo', 'destaque_2026', '', 'SE(ano=2026;1%;0%)', x,
        Object.assign({ soma: false, nota: 'Em 2026 a nota destaca CBS/IBS, mas o valor é compensado com PIS/COFINS: não aumenta o preço.' }, PCT)));
    }
    return B('TRIB_FORA', 'CBS e IBS — por fora (Reforma Tributária)', { resumo: true, colQtd: '', colValor: 'Alíquota', descricao: s ? 'No Simples, CBS/IBS ficam dentro do DAS, salvo opção pelo regime regular.' : 'Acrescidos ao valor dos serviços: o cliente do regime regular toma crédito.' }, linhas);
  }

  function moduloResumo(regime) {
    const s = regime === 'simples';
    return B('RESUMO', 'Quadro-resumo do preço', { colQtd: '', colValor: '', total: 'total_nota' }, [
      L('A', 'Custo direto — Módulos 1 a 4', 'custo_direto', '', '', 'REMUNERACAO+BENEFICIOS+INSUMOS+ENCARGOS', { soma: false, destaque: true }),
      L('B', 'Custo direto + Módulo 5 (antes dos tributos)', 'preco_sem_tributos', '', '', 'custo_direto+INDIRETOS', { soma: false }),
      L('C', 'Valor dos serviços (com tributos por dentro)', 'fatura_sem_cbs_ibs', '', '', 'preco_sem_tributos/(1-TRIB_DENTRO.valor)', { soma: false, nota: 'Preço ÷ (1 − soma das alíquotas por dentro): o tributo incide sobre o próprio preço.' }),
      L('D', 'Base de cálculo da CBS/IBS', 'base_cbs_ibs', '', '', s ? 'fatura_sem_cbs_ibs' : 'fatura_sem_cbs_ibs-iss-pis-cofins', { soma: false, nota: s ? '' : 'Na transição, ISS, PIS e COFINS não integram a base da CBS/IBS (LC 214/2025). ' + CONFIRA }),
      L('E', 'VALOR TOTAL DA NOTA (mensal)', 'total_nota', '', '', 'fatura_sem_cbs_ibs+TRIB_FORA', { soma: false, destaque: true }),
      L('F', 'Valor líquido a receber (após retenções)', 'valor_liquido', '', '', 'total_nota-RETENCOES', { soma: false, destaque: true }),
    ]);
  }

  function moduloRetencoes(regime) {
    const s = regime === 'simples';
    const x = 'valor*fatura_sem_cbs_ibs';
    const linhas = [
      L('A', 'INSS retido — cessão de mão de obra', 'inss_retido', '', '11%', x, Object.assign({ nota: 'Lei 8.212/1991, art. 31. Materiais e equipamentos discriminados na nota podem ser deduzidos da base.' }, PCT)),
      L('B', 'ISS retido pelo tomador', 'iss_retido', '', '0%', x, Object.assign({ nota: 'Quando o município do tomador exigir.' }, PCT)),
    ];
    if (!s) {
      linhas.push(
        L('C', 'IRRF', 'irrf', '', '1%', x, Object.assign({ nota: 'Limpeza, conservação, segurança e vigilância: 1%. Optantes do Simples são dispensados.' }, PCT)),
        L('D', 'CSRF — PIS/COFINS/CSLL retidos', 'csrf', '', 'SE(ano>=2027;1%;4,65%)', x, Object.assign({ nota: 'Lei 10.833/2003, art. 30. Com o fim de PIS/COFINS em 2027 restaria a CSLL (1%). ' + CONFIRA }, PCT)),
      );
    }
    linhas.push(L(s ? 'C' : 'E', 'CBS/IBS separados no pagamento (split payment)', 'retencao_split', '', 'split_payment', 'valor*TRIB_FORA', Object.assign({ nota: 'Ligue o parâmetro split_payment quando o recolhimento na liquidação financeira valer para o seu cliente.' }, NUM)));
    return B('RETENCOES', 'Retenções na fonte', { resumo: true, colQtd: '', colValor: '%' }, linhas);
  }

  function moduloIndicadores(regime) {
    const extra = regime === 'simples' ? '' : '+irpj_csll_real';
    return B('INDICADORES', 'Indicadores', { colQtd: '', colValor: '', semTotal: true }, [
      L('A', 'Encargos sobre a remuneração', 'encargos_pct', '', '', 'ENCARGOS/REMUNERACAO', { soma: false, fmt: 'pct' }),
      L('B', 'Fator: valor da nota ÷ remuneração', 'multiplicador', '', '', 'total_nota/REMUNERACAO', { soma: false, fmt: 'num', destaque: true }),
      L('C', 'Custo direto por funcionário', 'custo_por_funcionario', '', '', 'custo_direto/funcionarios', { soma: false }),
      L('D', 'Preço por funcionário', 'preco_por_funcionario', '', '', 'total_nota/funcionarios', { soma: false }),
      L('E', 'Preço por posto', 'preco_por_posto', '', '', 'total_nota/postos', { soma: false, destaque: true }),
      L('F', 'Lucro sobre o valor da nota', 'margem_lucro', '', '', 'lucro/total_nota', { soma: false, fmt: 'pct' }),
      L('G', 'Carga tributária sobre o valor da nota', 'carga_tributaria', '', '', '(TRIB_DENTRO+TRIB_FORA' + extra + ')/total_nota', { soma: false, fmt: 'pct', destaque: true }),
      L('H', 'Valor anual do contrato (12 meses)', 'valor_anual', '', '', 'total_nota*12', { soma: false }),
    ]);
  }

  // ───────────────────────── montagem ─────────────────────────
  function criar(regime) {
    const grupos = parametrosComuns();
    grupos.push(parametrosRegime(regime));
    grupos.push(parametrosReforma(regime));
    const agora = new Date().toISOString();
    return {
      versao: 1,
      id: uid('o'),
      criadoEm: agora,
      atualizadoEm: agora,
      modelo: regime,
      nome: regime === 'simples' ? 'Novo orçamento — Simples Nacional' : 'Novo orçamento — Regime normal',
      meta: { cliente: '', cnpj: '', servico: 'Portaria e ronda', local: '', data: agora.slice(0, 10), validadeDias: 30, responsavel: '', observacoes: '' },
      grupos: grupos.map(g => g.grupo),
      parametros: grupos.reduce((a, g) => a.concat(g.itens.map(p => Object.assign(p, { grupo: g.grupo }))), []),
      blocos: [
        moduloRemuneracao(),
        moduloBeneficios(),
        moduloInsumos(),
        ...modulosEncargos(regime),
        moduloIndiretos(regime),
        moduloTributosDentro(regime),
        moduloTributosFora(regime),
        moduloResumo(regime),
        moduloRetencoes(regime),
        moduloIndicadores(regime),
      ],
      principal: 'total_nota',
      simulacao: { de: 2026, ate: 2033, nomes: ['TRIB_DENTRO', 'TRIB_FORA', 'total_nota', 'valor_liquido', 'carga_tributaria'] },
    };
  }

  function emBranco() {
    const o = criar('normal');
    o.modelo = 'branco';
    o.nome = 'Novo orçamento em branco';
    o.parametros = [P('ano', 'Ano de faturamento', new Date().getFullYear(), 'num')];
    o.parametros[0].grupo = 'Geral';
    o.grupos = ['Geral'];
    o.blocos = [B('CUSTOS', 'Custos', { resumo: true }, [L('A', 'Novo item', 'item', 1, 0, 'qtd*valor')]),
      B('RESUMO', 'Quadro-resumo do preço', { colQtd: '', colValor: '', total: 'total_nota' }, [L('A', 'VALOR TOTAL DA NOTA (mensal)', 'total_nota', '', '', 'CUSTOS', { soma: false, destaque: true })])];
    o.simulacao = { de: 2026, ate: 2033, nomes: ['total_nota'] };
    return o;
  }

  const MODELOS = [
    { id: 'simples', titulo: 'Simples Nacional', descricao: 'Anexo IV (vigilância, limpeza, conservação): CPP fora do DAS; DAS pela RBT12 ou informado; CBS/IBS dentro do DAS, com opção pelo regime regular.', criar: () => criar('simples') },
    { id: 'normal', titulo: 'Regime normal', descricao: 'Lucro Presumido (ou Real por parâmetro): PIS/COFINS até 2026, IRPJ, CSLL, ISS em transição e CBS/IBS por fora a partir de 2027, com créditos e retenções.', criar: () => criar('normal') },
    { id: 'branco', titulo: 'Em branco', descricao: 'Comece do zero e monte os seus próprios blocos e fórmulas.', criar: emBranco },
  ];

  const api = { MODELOS, criar, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.PrecModelos = api;
})(typeof window !== 'undefined' ? window : globalThis);
