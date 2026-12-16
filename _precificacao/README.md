# Precificação de contratos

Sistema de planilha de custos e formação de preço para contratos de portaria, ronda, vigilância e limpeza. Nasceu da planilha *MODELO ORÇAMENTO PORTARIA E RONDA* (Módulos 1 a 5 + retenções) e foi ampliado.

**Acesso:** `https://gcos.starqia.com/precificacao/#<chave>`, sem senha. Só abre com o link completo, porque o sistema vai cifrado no site (`precificacao/app.bin`) e a chave fica depois do `#`, parte que o navegador nunca envia a servidor. Quem tem o link entra com a **conta Google**, e os orçamentos ficam salvos na conta dela, no Firestore do projeto `starqia-painel`, em `precificacao/{acesso}/contas/{uid}`. As regras do Firestore (repo `starqia-painel-leads`, `firestore.rules`) só aceitam o código de acesso do link atual, e cada conta só lê e grava os próprios orçamentos.

> Os fontes ficam em `_precificacao/`. Pasta que começa com `_` não é publicada pelo GitHub Pages (Jekyll).

## O que tem

**Orçamentos criados**: primeira aba, abre ao entrar. Lista todos os orçamentos da conta pelo nome do cliente (A–Z), com orçamento/serviço, regime, funcionários, valor mensal e data de alteração; busca e botões Abrir, Duplicar e Excluir. Ao gravar sem cliente, o sistema avisa e destaca o campo.

**1 · Dados**: o usuário preenche só três partes e grava (há também gravação automática).
- **I — Mão de obra**, por cargo: nome, salário bruto, quantidade, escala (12x36, 5x2, 6x1, 4x3), adicional (sim/não + %), adicional noturno (sim/não + % + horas por noite × noites da escala, com linha de DSR), hora extra (sim/não + % + horas/mês, com linha de DSR), hora extra 50% intrajornada (padrão 1 h por dia (plantão) da escala; 0 = intervalo concedido) e outros adicionais (nome + valor mensal).
- **II — Benefícios**, por funcionário: vale-transporte (valor de 1 passagem; total = passagem × 2 × dias da escala no mês de 31 dias), auxílio-alimentação (valor diário × dias da escala), descontos do empregado (VT: % do salário-base, padrão 6%, limitado ao VT de cada funcionário; alimentação: % do auxílio ou R$ por dia, limitado ao auxílio), cesta básica, seguro de vida, plano de saúde, AGF/benefício sindical, PPR (valor do ano ÷ 12) e outros (nome + valor mensal + desconto do funcionário em R$, que gera linha negativa).
- **III — Insumos**: lista com sugestões para adicionar (item, quantidade, valor unitário, mensal ou anual ÷ 12).
- **Regime, margem e tributo**: regime tributário da empresa prestadora (Simples, Presumido ou Real — define quais impostos entram no preço); margem de lucro (%); no Simples, a alíquota do DAS por UMA de duas opções: informada manualmente OU calculada pela receita bruta dos últimos 12 meses + Anexo (III ou IV); no Presumido, se a empresa paga adicional de IRPJ (Sim = 3,2% do faturamento).

**2 · Precificação e Orçamento**: quadro enxuto, linha a linha, que cabe em uma página A4. Mostra I a III, encargos (4.1 a 4.4; o afastamento maternidade entra na reposição do profissional ausente), custos indiretos e lucro, tributos, valor mensal da nota, valor anual, valor por funcionário, retenções e valor líquido. Tem os botões **Exportar Excel** (.xlsx editável com fórmulas, abas *Orçamento* e *Parâmetros*; nas colunas G e H da aba Orçamento, agrupadas e recolhíveis pelo botão − / +, fica a memória de cálculo de cada linha, fora da área de impressão) e **Imprimir / PDF**.

**Cargos e salários** (em Parâmetros): cadastro de pisos da conta, usado em todos os orçamentos. Ao clicar em Gravar, cada cargo preenchido (nome + salário) entra no cadastro ou atualiza o piso. Na Parte I, o campo Cargo abre essa lista, e escolher um cargo preenche o salário.

**Modelos prontos**: aparecem em "Novo orçamento" para todos os usuários. Ficam em `_precificacao/privado/modelos.json` (fora do Git, porque o repositório é público) e só vão ao site dentro do pacote cifrado. Para incluir ou trocar um modelo, peça ao Claude para ler o orçamento gravado na sua conta e atualizar esse arquivo, ou edite o JSON (mesmo formato de um orçamento, mais o campo `descricao`). Depois rode `publicar`. Guarde uma cópia do `modelos.json` junto com o `chaves.json`.

**Parâmetros** (não aparecem no orçamento final): regime (Simples, Presumido ou Real), ano de faturamento, jornada para horas extras (192, 210, 220 ou outro), dias por escala, encargos, custos indiretos, lucro, tabela do Simples, ISS, CBS/IBS da Reforma Tributária (EC 132/2023, LC 214/2025) e retenções. As alíquotas legais são valores de referência: confira antes de usar numa proposta.

- Valor-hora da hora extra = (salário + adicional) ÷ jornada; hora extra = valor-hora × (1 + %) × horas.
- Encargos incidem sobre a mão de obra (Parte I). No Simples (Anexo IV), INSS patronal fora do DAS e terceiros 0%.

## Arquivos

| Caminho | Conteúdo |
|---|---|
| `src/engine.js` | Motor de fórmulas (parser pt-BR, referências, ciclos, erros, simulação por ano) — sem DOM |
| `src/orcamento.js` | Campos do orçamento, parâmetros e geração da planilha (fórmulas do motor) |
| `src/xlsx.js` | Exportação para Excel com fórmulas, sem biblioteca externa |
| `src/app.js`, `src/app.css`, `src/index.html` | Interface |
| `test/*.test.mjs` | Testes do motor, do orçamento e do Excel (cada fórmula exportada é reavaliada e comparada com o valor do sistema) |
| `ferramentas/publicar.mjs` | Montar, cifrar e publicar; mostrar ou trocar o link de acesso |
| `ferramentas/servidor.mjs` | Servidor local para testar o site |
| `privado/` | **Fora do git.** `chaves.json`, com a chave do link |
| `../precificacao/index.html` | Página pública: lê a chave do link, faz o login Google, abre o sistema num iframe isolado e grava no Firestore |

## Comandos (na raiz do repositório)

```powershell
node --test _precificacao/test/*.test.mjs             # testes
node _precificacao/ferramentas/publicar.mjs montar    # gera _precificacao/dist/precificacao.html (abre direto no navegador, sem login, dados no navegador)
node _precificacao/ferramentas/publicar.mjs publicar  # monta, cifra em precificacao/app.bin e mostra o link
node _precificacao/ferramentas/publicar.mjs link      # mostra o link atual
node _precificacao/ferramentas/publicar.mjs novo-link # troca a chave: o link antigo para de abrir
node _precificacao/ferramentas/servidor.mjs           # http://localhost:5190/precificacao/#<chave>
```

Depois de `publicar`, faça commit e push para valer no site.

- **Trocar o link** (ex.: alguém não deve mais acessar): rode `novo-link`, troque o código de acesso em `starqia-painel-leads/firestore.rules` pelo novo, publique as regras (`npx firebase deploy --only firestore:rules --project starqia-painel`) e faça o push do site. Os orçamentos gravados com o código antigo continuam no Firestore, mas ninguém mais os lê pelo site.
- **Guarde uma cópia de `privado/chaves.json`.** Sem ela, o próximo `publicar` gera chave nova, e aí é preciso trocar o link.
- O login Google só funciona nos domínios autorizados do Firebase (Authentication › Settings › Authorized domains): `gcos.starqia.com` e `localhost`.
