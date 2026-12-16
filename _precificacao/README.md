# Precificação de contratos (Área do cliente)

Sistema de planilha de custos e formação de preço para contratos de portaria, ronda, vigilância e limpeza, publicado **só dentro da Área do cliente** (`https://gcos.starqia.com/area/`, com login e senha). Nasceu da planilha *MODELO ORÇAMENTO PORTARIA E RONDA* (Módulos 1 a 5 + retenções) e foi ampliado.

> A pasta começa com `_`, então o GitHub Pages (Jekyll) **não publica** estes arquivos. No site vai apenas o pacote cifrado `area/d-<id>.bin`.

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
| `ferramentas/area.mjs` | Montar, cifrar e publicar; cadastrar usuários da área |
| `ferramentas/servidor.mjs` | Servidor local para testar o site |
| `privado/` | **Fora do git.** `chaves.json` (chave do pacote cifrado) e `usuarios.json` (lista de logins, sem senha) |

## Comandos (na raiz do repositório)

```powershell
node --test _precificacao/test/engine.test.mjs      # testes
node _precificacao/ferramentas/area.mjs montar      # gera _precificacao/dist/precificacao.html (abrir no navegador para testar)
node _precificacao/ferramentas/area.mjs publicar    # monta + cifra em area/d-<id>.bin
node _precificacao/ferramentas/area.mjs usuario     # cria/atualiza um login e dá acesso à Precificação
node _precificacao/ferramentas/area.mjs remover <login>
node _precificacao/ferramentas/servidor.mjs         # http://localhost:5190/area/
```

Depois de `publicar` ou `usuario`: commit e push para valer no site.

- **Guarde uma cópia de `privado/chaves.json`** (ex.: no Drive, pasta restrita). Sem ela, republicar gera chave nova e todos os usuários precisam ser recadastrados.
- `usuario` com um login que já existe pede a **senha atual** e mantém os outros documentos dele; sem a senha, não altera nada.
- A senha é digitada no terminal (não aparece e não é gravada). O registro do usuário fica cifrado (PBKDF2 600 mil iterações + AES-256-GCM).

## Onde ficam os orçamentos

O aplicativo roda num iframe isolado dentro da área; a página da área guarda os dados por ele:

1. **No navegador**, cifrados com a chave do usuário (`localStorage` do site). Use *Exportar* para ter cópia em arquivo.
2. **No Google Drive (opcional)**: se o login tiver a chave de uma empresa do Apps Script *STARQIA Orçamentos* (pergunta feita pelo comando `usuario`), os orçamentos ficam em `dados-precificacao.json` na pasta da empresa, separados dos contratos da ferramenta `/orcamento/`. Requer o `Codigo.gs` com suporte a coleções publicado como **nova versão** (Implantar › Gerenciar implantações › editar › Nova versão). Se o script antigo responder, a área percebe que ele não entende coleções e **não grava** nada no Drive.
