// Verifica os padrões OSCEIA nos arquivos alterados da branch (AGENTS.md): regras Angular só em projeto com angular.json;
// any e LGPD valem também em React e em repositório genérico. As regras de código olham o src/ (sem src/, o repositório
// todo); a de segredos (chave, token, .env versionado) olha todo arquivo alterado, em qualquer pasta.
// Roda no .githooks/pre-push, junto com a verificação; não existe mais job de lint/scan no GitHub Actions.
// Uso: node scripts/verificar-padroes.mjs [sha]   (padrão: HEAD; compara com a main)
//      node scripts/verificar-padroes.mjs --all   (varre todos os arquivos versionados)
// Exceções intencionais: comentário na linha, // osceia-allow-effect, // osceia-allow-any e osceia-allow-segredo
// (exemplo falso e documentado, nunca segredo real).
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const git = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tentar = (...args) => { try { return git(...args); } catch { return ''; } };

const todos = process.argv.includes('--all');
const sha = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'HEAD';

function arquivosAlterados() {
  if (todos) return git('ls-files').split('\n');
  const base = ['origin/main', 'main'].map((r) => tentar('merge-base', r, sha)).find(Boolean);
  if (!base) return git('ls-files').split('\n');
  return git('diff', '--name-only', '--diff-filter=ACMR', `${base}..${sha}`).split('\n');
}

const EXT_CODIGO = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

// Regras de código: erro bloqueia o push; aviso só informa.
const regras = [
  { angular: true, nivel: 'erro', ext: '.html', re: /\*ngIf|\*ngFor|\*ngSwitch|\[ngStyle\]/, msg: 'Diretiva antiga. Use @if/@for/@switch e style binding.' },
  { angular: true, nivel: 'aviso', ext: '.html', re: /\[ngClass\]="\{/, msg: 'ngClass com objeto. Prefira [class.nome]="cond".' },
  { angular: true, nivel: 'erro', ext: '.ts', re: /@Input\(|@Output\(/, msg: '@Input/@Output. Use input()/output().' },
  { angular: true, nivel: 'erro', ext: '.ts', re: /@NgModule\(/, msg: 'NgModule. Use apenas componentes standalone.' },
  { nivel: 'erro', exts: EXT_CODIGO, re: /console\.log.*(cpf|email|token|password|senha|jwt)/i, msg: '[LGPD] Possível dado sensível em console.log.' },
  { angular: true, nivel: 'aviso', ext: '.ts', re: /\beffect\(/, ignora: 'osceia-allow-effect', msg: 'effect(). Prefira computed()/toObservable; intencional: // osceia-allow-effect.' },
  { nivel: 'aviso', exts: ['.ts', '.tsx'], re: /: any\b|as any\b/, ignora: 'osceia-allow-any', msg: "Uso de 'any'. Prefira unknown; intencional: // osceia-allow-any." },
];

// Segredos: valem para qualquer arquivo de texto alterado. Os padrões não casam com a própria fonte deste arquivo.
const SEGREDOS = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, msg: 'chave privada' },
  { re: /\bAKIA[0-9A-Z]{16}\b/, msg: 'chave de acesso AWS' },
  { re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, msg: 'token do GitHub' },
  { re: /\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}/, msg: 'chave de API (OpenAI/Anthropic)' },
  // Chave web do Firebase (AIza...) é pública por desenho (references/auth-firebase.md): só aviso, para conferir se não é
  // outra chave do Google (ex.: Maps sem restrição), que mora em secret.
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/, msg: 'chave de API do Google (a config web do Firebase é pública; outra chave vai em secret)', nivel: 'aviso' },
  // JWT: a chave anon do Supabase é pública (references/supabase.md); service_role e tokens de usuário não.
  { re: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/, msg: 'JWT que não é a chave anon (ex.: service_role do Supabase ou token de usuário)', valida: jwtSensivel },
  { re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:/@]+:[^\s@]+@/, msg: 'URL de banco com senha' },
];

/** true quando o JWT da linha não é a chave anon pública do Supabase (role "anon"); ilegível conta como sensível. */
function jwtSensivel(linha) {
  const payload = /\beyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{10,}/.exec(linha)?.[1];
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role !== 'anon';
  } catch {
    return true;
  }
}

/** .env versionado (exceto .env.example, .env.sample e afins): arquivo de segredos fora do lugar. */
export const ehEnv = (arquivo) => /(^|\/)\.env(\.[\w.-]+)?$/.test(arquivo) && !/\.(example|sample|modelo|template)$/.test(arquivo);

/** Regras de código valem no src/; sem src/ (repositório genérico, ex.: Deno/Supabase), no repositório todo. */
const ehCodigo = (arquivo) => !existsSync('src') || arquivo.startsWith('src/');

/** Aplica as regras de código ao conteúdo de um arquivo e devolve os achados `{ nivel, linha, msg }`. */
export function verificarConteudo(arquivo, conteudo) {
  const achados = [];
  const angular = existsSync('angular.json');
  for (const regra of regras.filter((r) => (angular || !r.angular) && (r.exts ?? [r.ext]).some((e) => arquivo.endsWith(e)))) {
    conteudo.split('\n').forEach((linha, i) => {
      if (!regra.re.test(linha) || (regra.ignora && linha.includes(regra.ignora))) return;
      achados.push({ nivel: regra.nivel, linha: i + 1, msg: regra.msg });
    });
  }
  return achados;
}

/** Achados de segredo no conteúdo de `arquivo`: `{ nivel, linha, msg }`. */
export function verificarSegredos(arquivo, conteudo) {
  if (ehEnv(arquivo)) {
    return [{ nivel: 'erro', linha: 1, msg: '[Segredo] arquivo .env versionado. Tire do Git (git rm --cached) e use um .env.example.' }];
  }
  const achados = [];
  conteudo.split('\n').forEach((linha, i) => {
    if (linha.includes('osceia-allow-segredo')) return;
    const achado = SEGREDOS.find(({ re, valida }) => re.test(linha) && (!valida || valida(linha)));
    if (achado) {
      achados.push({ nivel: achado.nivel ?? 'erro', linha: i + 1, msg: `[Segredo] possível ${achado.msg}. Use secret ou variável de ambiente; exemplo falso: osceia-allow-segredo.` });
    }
  });
  return achados;
}

/** Achados de um arquivo: regras de código (quando é código do projeto) e segredos (sempre, menos neste script e em binário). */
function achadosDe(arquivo) {
  const conteudo = readFileSync(arquivo, 'utf8');
  const codigo = ehCodigo(arquivo) ? verificarConteudo(arquivo, conteudo) : [];
  // Lockfiles e minificados: hashes em base64 dariam falso positivo.
  const ignorar = arquivo === 'scripts/verificar-padroes.mjs' || conteudo.includes('\0')
    || /(^|\/)(package-lock\.json|deno\.lock|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$|\.min\.(js|css)$/.test(arquivo);
  return ignorar ? codigo : [...codigo, ...verificarSegredos(arquivo, conteudo)];
}

function main() {
  // Só arquivo regular: submódulo (gitlink) e pasta ficam de fora (readFileSync daria EISDIR).
  const arquivos = arquivosAlterados().filter((f) => f && existsSync(f) && statSync(f).isFile());
  let erros = 0;
  let avisos = 0;
  for (const arquivo of arquivos) {
    for (const { nivel, linha, msg } of achadosDe(arquivo)) {
      console.error(`${nivel === 'erro' ? 'ERRO ' : 'aviso'} ${arquivo}:${linha}  ${msg}`);
      if (nivel === 'erro') erros++; else avisos++;
    }
  }
  console.error(`padrões OSCEIA: ${arquivos.length} arquivo(s), ${erros} erro(s), ${avisos} aviso(s).`);
  process.exit(erros ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
