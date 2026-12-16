#!/usr/bin/env node
// Precificação — montar e publicar em gcos.starqia.com/precificacao/
//
//   node _precificacao/ferramentas/publicar.mjs montar      → _precificacao/dist/precificacao.html (teste local, sem login)
//   node _precificacao/ferramentas/publicar.mjs publicar    → precificacao/app.bin (cifrado) e mostra o link de acesso
//   node _precificacao/ferramentas/publicar.mjs link        → mostra o link de acesso atual
//   node _precificacao/ferramentas/publicar.mjs novo-link   → troca a chave: o link antigo deixa de abrir o sistema
//
// Acesso: só quem tem o link (a chave vai depois do "#", nunca é enviada a servidor) e entra com uma conta Google.
// Os orçamentos ficam no Firestore do projeto starqia-painel, em precificacao/{acesso}/contas/{uid}, onde
// {acesso} = código derivado da chave. As regras do Firestore (repo starqia-painel-leads, firestore.rules)
// só aceitam códigos de acesso listados lá: ao trocar o link, atualize a lista e publique as regras.
//
// A chave fica em _precificacao/privado/chaves.json (fora do git). Guarde uma cópia segura.

import { webcrypto as wc, randomBytes, createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = wc.subtle;
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PREC = path.resolve(AQUI, '..');
const RAIZ = path.resolve(RAIZ_PREC, '..');
const SAIDA = path.join(RAIZ, 'precificacao');
const PRIV = path.join(RAIZ_PREC, 'privado');
const DIST = path.join(RAIZ_PREC, 'dist');
const ARQ_CHAVES = path.join(PRIV, 'chaves.json');
const URL_SITE = 'https://gcos.starqia.com/precificacao/';

const b64url = b => Buffer.from(b).toString('base64url');
const lerJson = (p, pad) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return pad; } };
const gravarJson = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2)); };

/** Código de acesso gravado no caminho do Firestore (não revela a chave). Igual ao da página. */
function codigoAcesso(chave) {
  return createHash('sha256').update('gcos-precificacao/acesso:' + chave).digest('hex').slice(0, 32);
}

function montar() {
  const src = path.join(RAIZ_PREC, 'src');
  const ler = f => fs.readFileSync(path.join(src, f), 'utf8');
  const seguro = s => s.replace(/<\/script/gi, '<\\/script');
  const html = ler('index.html')
    .replace('/*@@CSS@@*/', () => ler('app.css'))
    .replace('/*@@ENGINE@@*/', () => seguro(ler('engine.js')))
    .replace('/*@@ORCAMENTO@@*/', () => seguro(ler('orcamento.js')))
    .replace('/*@@XLSX@@*/', () => seguro(ler('xlsx.js')))
    // modelos prontos: ficam em privado/ (fora do repositório público) e só vão dentro do pacote cifrado
    .replace('/*@@MODELOS@@*/', () => seguro('window.PrecModelos = ' + JSON.stringify(lerJson(path.join(PRIV, 'modelos.json'), [])) + ';'))
    .replace('/*@@APP@@*/', () => seguro(ler('app.js')));
  fs.mkdirSync(DIST, { recursive: true });
  const saida = path.join(DIST, 'precificacao.html');
  fs.writeFileSync(saida, html);
  console.log(`Montado: ${path.relative(RAIZ, saida)} (${(html.length / 1024).toFixed(0)} KB)`);
  return html;
}

function chave(nova) {
  const c = lerJson(ARQ_CHAVES, {});
  if (nova || !c.link) {
    if (c.link) c.anteriores = (c.anteriores || []).concat([{ chave: c.link, ate: new Date().toISOString() }]);
    c.link = b64url(randomBytes(32));
    delete c.precificacao; // formato antigo (área com senha)
    gravarJson(ARQ_CHAVES, c);
    console.log(`Chave nova gravada em ${path.relative(RAIZ, ARQ_CHAVES)}. Guarde uma cópia segura.`);
  }
  return c.link;
}

function mostrarLink(k) {
  console.log('\nLink de acesso (envie só para quem deve usar):\n  ' + URL_SITE + '#' + k);
  console.log('\nCódigo de acesso para as regras do Firestore (starqia-painel-leads/firestore.rules):\n  ' + codigoAcesso(k) + '\n');
}

async function publicar() {
  const html = montar();
  const k = chave(false);
  const ck = await S.importKey('raw', Buffer.from(k, 'base64url'), 'AES-GCM', false, ['encrypt']);
  const iv = randomBytes(12);
  const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, ck, gzipSync(Buffer.from(html, 'utf8'), { level: 9 })));
  fs.mkdirSync(SAIDA, { recursive: true });
  const out = Buffer.concat([iv, Buffer.from(ct)]);
  fs.writeFileSync(path.join(SAIDA, 'app.bin'), out);
  console.log(`Publicado cifrado: precificacao/app.bin (${(out.length / 1024).toFixed(0)} KB). Faça commit e push para ir ao ar.`);
  mostrarLink(k);
}

const cmds = {
  montar: async () => { montar(); },
  publicar,
  link: async () => mostrarLink(chave(false)),
  'novo-link': async () => { chave(true); await publicar(); console.log('Atenção: troque o código de acesso nas regras do Firestore e publique-as; o link antigo já não abre o sistema após o push.'); },
};
const cmd = process.argv[2];
if (!cmds[cmd]) { console.log('Uso: node _precificacao/ferramentas/publicar.mjs montar | publicar | link | novo-link'); process.exit(1); }
cmds[cmd]().catch(e => { console.error(e); process.exit(1); });

export { codigoAcesso };
