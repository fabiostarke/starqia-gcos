# Precificação de contratos

Sistema de planilha de custos e formação de preço para contratos de portaria, ronda, vigilância e limpeza. Nasceu da planilha *MODELO ORÇAMENTO PORTARIA E RONDA* (Módulos 1 a 5 + retenções) e foi ampliado.

**Acesso:** `https://gcos.starqia.com/precificacao/#<chave>`, sem senha. Só abre com o link completo, porque o sistema vai cifrado no site (`precificacao/app.bin`) e a chave fica depois do `#`, parte que o navegador nunca envia a servidor. Quem tem o link entra com a **conta Google**, e os orçamentos ficam salvos na conta dela, no Firestore do projeto `starqia-painel`, em `precificacao/{acesso}/contas/{uid}`. As regras do Firestore (repo `starqia-painel-leads`, `firestore.rules`) só aceitam o código de acesso do link atual, e cada conta só lê e grava os próprios orçamentos.

> Os fontes ficam em `_precificacao/`. Pasta que começa com `_` não é publicada pelo GitHub Pages (Jekyll).

## O que tem

- **Dois modelos**: *Simples Nacional* (Anexo IV por padrão: CPP fora do DAS; DAS pela RBT12 ou informado) e *Regime normal* (Lucro Presumido; Lucro Real por parâmetro). Também dá para começar em branco.
- **Tudo editável**: parâmetros, blocos, linhas, quantidades, valores, percentuais, fórmulas, nomes, formatos, o que soma no total (Σ), o que aparece no resumo e os textos. Desfazer, duplicar, exportar/importar `.json`, imprimir/PDF (planilha completa ou resumo para o cliente).
- **Fórmulas em português**, no estilo da planilha: `qtd*valor`, `SE(ano>=2027;0%;0,65%)`, `SOMA(a;b)`, vírgula decimal, `20%`. Cada linha tem um nome (`porteiro_noturno`), cada bloco um total (`REMUNERACAO`, `ENC_PREV.valor`). Trocar um nome atualiza todas as fórmulas. Autocompletar de nomes ao digitar.
- **Reforma Tributária (EC 132/2023, LC 214/2025)**: CBS e IBS por fora, PIS/COFINS até 2026, ISS em transição (90% → 60% de 2029 a 2032, extinto em 2033), destaque de teste em 2026, crédito de CBS/IBS sobre insumos (folha não gera crédito), opção do optante do Simples pelo regime regular e split payment. A aba **Reforma ano a ano** recalcula o mesmo orçamento de 2026 a 2033.
- Alíquotas legais e estimativas (CBS 8,8%, IBS 17,7%, tabelas do Simples, retenções) são **parâmetros com nota de fonte** — confira antes de usar numa proposta.

## Arquivos

| Caminho | Conteúdo |
|---|---|
| `src/engine.js` | Motor de fórmulas (parser pt-BR, referências, ciclos, erros, simulação por ano) — sem DOM |
| `src/modelos.js` | Modelos Simples Nacional, Regime normal e Em branco |
| `src/app.js`, `src/app.css`, `src/index.html` | Interface |
| `test/engine.test.mjs` | Testes (inclui a prova de que o modelo Simples reproduz a aba *VENDAS ORÇAMENTO PORTARIA + RONDA*: R$ 23.796,52) |
| `ferramentas/publicar.mjs` | Montar, cifrar e publicar; mostrar ou trocar o link de acesso |
| `ferramentas/servidor.mjs` | Servidor local para testar o site |
| `privado/` | **Fora do git.** `chaves.json`, com a chave do link |
| `../precificacao/index.html` | Página pública: lê a chave do link, faz o login Google, abre o sistema num iframe isolado e grava no Firestore |

## Comandos (na raiz do repositório)

```powershell
node --test _precificacao/test/engine.test.mjs        # testes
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
