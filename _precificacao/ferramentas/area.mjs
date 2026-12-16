#!/usr/bin/env node
/*
 * STARQIA.GCOS – Área do cliente: montar e publicar a Precificação e cadastrar usuários.
 *
 *   node _precificacao/ferramentas/area.mjs montar
 *       Junta src/ num único HTML em _precificacao/dist/precificacao.html (para testar no navegador).
 *
 *   node _precificacao/ferramentas/area.mjs publicar
 *       Monta, comprime e cifra (AES-256-GCM) em area/d-<id>.bin. A chave fica em
 *       _precificacao/privado/chaves.json (NÃO vai para o git; guarde uma cópia segura).
 *       Republicar mantém o mesmo arquivo e a mesma chave: os usuários não precisam mudar nada.
 *
 *   node _precificacao/ferramentas/area.mjs usuario
 *       Cria ou atualiza um login da área (pergunta usuário, senha e nome).
 *       Se o login já existe, a senha atual abre o registro e os documentos dele são mantidos.
 *       Dá acesso à Precificação e, opcionalmente, liga a nuvem (chave da empresa no Apps Script).
 *
 *   node _precificacao/ferramentas/area.mjs remover <login>
 *       Apaga o arquivo do login em area/ (o acesso acaba quando o site for publicado).
 *
 * Nada aqui grava senha em disco. O registro do usuário é cifrado com PBKDF2 (600 mil iterações)
 * + AES-256-GCM, no mesmo formato que area/index.html lê.
 */
import { webcrypto as wc, randomBytes, createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const S = wc.subtle;
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PREC = path.resolve(AQUI, '..');
const RAIZ = path.resolve(RAIZ_PREC, '..');
const AREA = path.join(RAIZ, 'area');
const PRIV = path.join(RAIZ_PREC, 'privado');
const DIST = path.join(RAIZ_PREC, 'dist');
const ARQ_CHAVES = path.join(PRIV, 'chaves.json');
const ARQ_USUARIOS = path.join(PRIV, 'usuarios.json');
const PEPPER = 'starqia-gcos-area/v1:';
const ITER = 600000;
const NUVEM_URL = 'https://script.google.com/macros/s/AKfycbwQIsdUuPn6SmSC7F209VnHQW2T9Aar_F8YhXpJWad4NnS-hR6tRQCfin9vsHCwqZAE/exec';
const DOC = { app: 'precificacao', title: 'Precificação de contratos', subtitle: 'Planilha de custos e formação de preço — Simples Nacional e regime normal, com CBS/IBS' };

const b64 = u => Buffer.from(u).toString('base64');
const deB64 = s => new Uint8Array(Buffer.from(s, 'base64'));
const lerJson = (f, padrao) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : padrao);
const gravarJson = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n'); };

// ───────────────────────── montar ─────────────────────────
function montar() {
  const src = p => fs.readFileSync(path.join(RAIZ_PREC, 'src', p), 'utf8');
  const seguro = js => js.replace(/<\/script/gi, '<\\/script');
  const html = src('index.html')
    .replace('/*@@CSS@@*/', () => src('app.css'))
    .replace('/*@@ENGINE@@*/', () => seguro(src('engine.js')))
    .replace('/*@@MODELOS@@*/', () => seguro(src('modelos.js')))
    .replace('/*@@APP@@*/', () => seguro(src('app.js')));
  fs.mkdirSync(DIST, { recursive: true });
  const saida = path.join(DIST, 'precificacao.html');
  fs.writeFileSync(saida, html);
  console.log(`Montado: ${path.relative(RAIZ, saida)} (${(html.length / 1024).toFixed(0)} KB)`);
  return html;
}

// ───────────────────────── chaves do documento ─────────────────────────
function chavesDoc() {
  const c = lerJson(ARQ_CHAVES, {});
  if (!c[DOC.app]) {
    c[DOC.app] = { file: 'd-' + randomBytes(12).toString('hex') + '.bin', key: b64(randomBytes(32)) };
    gravarJson(ARQ_CHAVES, c);
    console.log(`Chave nova criada em ${path.relative(RAIZ, ARQ_CHAVES)}. Guarde uma cópia segura (sem ela, republicar exige recadastrar os usuários).`);
  }
  return c[DOC.app];
}

async function publicar() {
  const html = montar();
  const { file, key } = chavesDoc();
  const k = await S.importKey('raw', deB64(key), 'AES-GCM', false, ['encrypt']);
  const iv = randomBytes(12);
  const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, k, gzipSync(Buffer.from(html, 'utf8'), { level: 9 })));
  const out = Buffer.concat([iv, Buffer.from(ct)]);
  fs.writeFileSync(path.join(AREA, file), out);
  console.log(`Publicado cifrado: area/${file} (${(out.length / 1024).toFixed(0)} KB). Faça commit e push para ir ao ar.`);
}

// ───────────────────────── usuários ─────────────────────────
function arquivoUsuario(login) {
  const h = createHash('sha256').update(PEPPER + login.trim().toLowerCase().normalize('NFC')).digest('hex');
  return 'u-' + h.slice(0, 32) + '.json';
}
async function chaveSenha(senha, sal, usos) {
  const base = await S.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return S.deriveKey({ name: 'PBKDF2', salt: sal, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, usos);
}
async function abrirRegistro(v, senha) {
  const base = await S.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const k = await S.deriveKey({ name: 'PBKDF2', salt: deB64(v.salt), iterations: v.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await S.decrypt({ name: 'AES-GCM', iv: deB64(v.iv) }, k, deB64(v.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function fecharRegistro(reg, senha) {
  const sal = randomBytes(16), iv = randomBytes(12);
  const k = await chaveSenha(senha, sal, ['encrypt']);
  const ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(reg))));
  return { v: 1, iter: ITER, salt: b64(sal), iv: b64(iv), ct: b64(ct) };
}

const rl = () => readline.createInterface({ input: process.stdin, output: process.stdout });
function perguntar(q, padrao) {
  return new Promise(res => { const r = rl(); r.question(q + (padrao ? ` [${padrao}]` : '') + ': ', a => { r.close(); res(a.trim() || padrao || ''); }); });
}
function senhaOculta(q) {
  return new Promise((res, rej) => {
    const ent = process.stdin;
    if (!ent.isTTY) { perguntar(q).then(res, rej); return; }
    process.stdout.write(q + ': ');
    let s = '';
    ent.setRawMode(true); ent.resume(); ent.setEncoding('utf8');
    const on = ch => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { ent.setRawMode(false); ent.pause(); ent.removeListener('data', on); process.stdout.write('\n'); res(s); return; }
        if (c === '\u0003') { ent.setRawMode(false); process.stdout.write('\n'); process.exit(1); }
        if (c === '\u007f' || c === '\b') { if (s.length) { s = s.slice(0, -1); process.stdout.write('\b \b'); } continue; }
        s += c; process.stdout.write('•');
      }
    };
    ent.on('data', on);
  });
}

async function usuario() {
  const { file, key } = chavesDoc();
  if (!fs.existsSync(path.join(AREA, file))) console.log('Aviso: o documento ainda não foi publicado. Rode "publicar" antes do commit.');
  const login = (await perguntar('Usuário (login)')).toLowerCase();
  if (!login) return;
  const arq = arquivoUsuario(login);
  const caminho = path.join(AREA, arq);
  let reg = null, senha = '';
  if (fs.existsSync(caminho)) {
    senha = await senhaOculta('Senha ATUAL deste usuário');
    try { reg = await abrirRegistro(JSON.parse(fs.readFileSync(caminho, 'utf8')), senha); }
    catch (e) { console.error('Senha incorreta: o registro não abriu. Nada foi alterado.'); process.exit(1); }
    console.log(`Registro aberto: ${reg.name} · documentos: ${reg.docs.map(d => d.title).join(', ') || 'nenhum'}`);
    const trocar = (await perguntar('Trocar a senha? (s/n)', 'n')).toLowerCase() === 's';
    if (trocar) senha = '';
  } else {
    reg = { name: '', docs: [] };
    console.log('Login novo.');
  }
  reg.name = await perguntar('Nome exibido', reg.name || login);
  while (!senha) {
    const a = await senhaOculta('Nova senha (mín. 10 caracteres)');
    if (a.length < 10) { console.log('Muito curta.'); continue; }
    const b = await senhaOculta('Repita a nova senha');
    if (a !== b) { console.log('As senhas não conferem.'); continue; }
    senha = a;
  }
  const atual = reg.docs.find(d => d.app === DOC.app);
  const nuvemAtual = atual && atual.nuvem && atual.nuvem.chave;
  console.log('Nuvem (opcional): com a chave da empresa no Apps Script "STARQIA Orçamentos", os orçamentos ficam no Drive e aparecem em qualquer computador.');
  const chaveNuvem = await perguntar('Chave da empresa (Enter = só neste navegador' + (nuvemAtual ? '; "-" remove a atual' : '') + ')', nuvemAtual ? '(manter)' : '');
  const doc = Object.assign({}, atual || {}, DOC, { file, key, skey: (atual && atual.skey) || b64(randomBytes(32)) });
  if (chaveNuvem === '-') delete doc.nuvem;
  else if (chaveNuvem && chaveNuvem !== '(manter)') {
    if (!/^[a-f0-9]{24,64}$/i.test(chaveNuvem)) { console.error('Chave inválida (esperado o código de 32 letras/números do link ?k=...).'); process.exit(1); }
    doc.nuvem = { url: NUVEM_URL, chave: chaveNuvem };
  }
  reg.docs = reg.docs.filter(d => d.app !== DOC.app).concat(doc);
  fs.writeFileSync(caminho, JSON.stringify(await fecharRegistro(reg, senha)));
  const lista = lerJson(ARQ_USUARIOS, {});
  lista[login] = { arquivo: arq, nome: reg.name, nuvem: !!doc.nuvem, atualizadoEm: new Date().toISOString() };
  gravarJson(ARQ_USUARIOS, lista);
  console.log(`Pronto: area/${arq} (${reg.docs.length} documento(s)). Faça commit e push para valer no site.`);
}

function remover(login) {
  if (!login) { console.error('Informe o login.'); process.exit(1); }
  const arq = arquivoUsuario(login);
  const caminho = path.join(AREA, arq);
  if (!fs.existsSync(caminho)) { console.error('Login não encontrado.'); process.exit(1); }
  fs.unlinkSync(caminho);
  const lista = lerJson(ARQ_USUARIOS, {}); delete lista[login.toLowerCase()]; gravarJson(ARQ_USUARIOS, lista);
  console.log(`Removido: area/${arq}. Faça commit e push para valer no site.`);
}

export { montar, publicar, chavesDoc, arquivoUsuario, abrirRegistro, fecharRegistro, AREA, DOC };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, arg] = process.argv.slice(2);
  const cmds = { montar: async () => montar(), publicar, usuario, remover: async () => remover(arg) };
  if (!cmds[cmd]) { console.log('Uso: node _precificacao/ferramentas/area.mjs montar | publicar | usuario | remover <login>'); process.exit(1); }
  cmds[cmd]().catch(e => { console.error(e); process.exit(1); });
}
