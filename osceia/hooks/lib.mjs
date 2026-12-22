// Utilitários comuns aos hooks da skill osceia. Só Node (sem bash, jq ou sed): roda igual em Windows, Linux e macOS.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOOKS_DIR = dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_DIR = join(HOOKS_DIR, '..', 'templates', 'harness');
/** Arquivos que substituem os de templates/harness/ em repositório de stack genérica (nem Angular nem React). */
export const GENERICO_DIR = join(HOOKS_DIR, '..', 'templates', 'generico');
/** Seção 2 (Testes) do harness.config de repositório genérico: comandos de verificação do próprio repositório. */
export const SECAO_2_GENERICO = join(HOOKS_DIR, '..', 'templates', 'secao-2-generico.md');
/** Arquivos da raiz de um workspace (pasta que reúne vários repositórios OSCEIA). */
export const WORKSPACE_DIR = join(HOOKS_DIR, '..', 'templates', 'workspace');
export const WORKSPACE_CONFIG = '.agents/workspace.config';
/** Arquivos do harness que só fazem sentido com package.json (versão e release do Node). */
const SO_COM_PACKAGE_JSON = [
  'release-please-config.json', '.release-please-manifest.json', '.github/workflows/release-please.yml', 'scripts/release.mjs',
];

/** Lê o package.json de `raiz` (ou null se não existir / for inválido). */
export function lerPackageJson(raiz) {
  const arquivo = join(raiz, 'package.json');
  if (!existsSync(arquivo)) return null;
  try {
    return JSON.parse(readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

/** true quando `pasta` é a raiz de um repositório git (`.git` é pasta, ou arquivo numa worktree). */
export const temGit = (pasta) => existsSync(join(pasta, '.git'));

/**
 * Detecta a stack do projeto em `raiz`: "angular", "react", "generico" ou "" (não é projeto OSCEIA).
 * Genérico: repositório de outra stack (ex.: Deno/Supabase, HTML) que já tem o harness ou que está num workspace OSCEIA.
 */
export function osceiaStack(raiz = process.cwd()) {
  if (existsSync(join(raiz, 'angular.json'))) return 'angular';
  const pkg = lerPackageJson(raiz);
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
  if ('react' in deps) return 'react';
  if (existsSync(join(raiz, '.agents', 'harness.config'))) return 'generico';
  if (temGit(raiz) && existsSync(join(dirname(resolve(raiz)), WORKSPACE_CONFIG))) return 'generico';
  return '';
}

/** Repositórios git filhos diretos de `raiz` (pastas que começam com ponto ficam de fora), com caminho absoluto. */
export function reposDoWorkspace(raiz) {
  return pastasFilhas(raiz).filter(temGit);
}

/** Pastas filhas diretas de `raiz` que não começam com ponto, com caminho absoluto e em ordem alfabética. */
export function pastasFilhas(raiz) {
  return readdirSync(raiz, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules')
    .map((d) => join(resolve(raiz), d.name))
    .sort();
}

/**
 * true quando `raiz` é um workspace OSCEIA: não é repositório git e já tem o `.agents/workspace.config` ou reúne
 * algum repositório da OSCEIA (remoto em github.com/osceiatech ou com harness). Pasta qualquer com repositórios de
 * outras origens não é workspace: a skill não se impõe fora da OSCEIA.
 */
export function ehWorkspace(raiz = process.cwd()) {
  if (temGit(raiz)) return false;
  if (existsSync(join(raiz, WORKSPACE_CONFIG))) return true;
  try {
    return reposDoWorkspace(raiz).some((repo) => existsSync(join(repo, '.agents', 'harness.config'))
      || /github\.com[^:/]*[:/]osceiatech\//i.test(git(repo, 'remote', 'get-url', 'origin') ?? ''));
  } catch {
    return false;
  }
}

/** Lista recursiva dos arquivos de `pasta`, relativos a ela e com barras normais. */
export function listarArquivos(pasta, prefixo = '') {
  if (!existsSync(join(pasta, prefixo))) return [];
  return readdirSync(join(pasta, prefixo), { withFileTypes: true }).flatMap((item) => {
    const rel = prefixo ? `${prefixo}/${item.name}` : item.name;
    return item.isDirectory() ? listarArquivos(pasta, rel) : [rel];
  });
}

/**
 * Arquivos do harness para a stack: Map de caminho relativo (barras normais) para o arquivo-modelo.
 * Em stack genérica, templates/generico/ substitui os modelos de mesmo nome e, sem package.json, o release-please fica de fora.
 */
export function arquivosDoHarness(raiz, stack = osceiaStack(raiz)) {
  const mapa = new Map(listarArquivos(TEMPLATES_DIR).map((rel) => [rel, join(TEMPLATES_DIR, rel)]));
  if (stack !== 'generico') return mapa;
  for (const rel of listarArquivos(GENERICO_DIR)) mapa.set(rel, join(GENERICO_DIR, rel));
  if (!lerPackageJson(raiz)) for (const rel of SO_COM_PACKAGE_JSON) mapa.delete(rel);
  return mapa;
}

/** Modelo do harness.config para a stack (em LF): em stack genérica, a seção 2 vem de templates/secao-2-generico.md. */
export function modeloDoConfig(stack) {
  const modelo = paraLF(readFileSync(join(TEMPLATES_DIR, '.agents', 'harness.config'), 'utf8'));
  if (stack !== 'generico') return modelo;
  const secao2 = paraLF(readFileSync(SECAO_2_GENERICO, 'utf8')).replace(/\n+$/, '');
  return modelo.replace(/^## 2\.[\s\S]*?(?=^## 3\.)/m, `${secao2}\n\n`);
}

/** Roda git em `cwd`; devolve a saída (sem espaços nas pontas) ou null se falhar. */
export function git(cwd, ...args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/** Normaliza fins de linha para LF (o Git do Windows com autocrlf=true entrega CRLF). */
export const paraLF = (texto) => texto.replace(/\r\n/g, '\n');

/** Caminho com barras normais, para comparar e exibir igual nos três sistemas. */
export const barras = (caminho) => caminho.split('\\').join('/');

/** true quando o módulo de `urlDoModulo` foi chamado direto pela linha de comando (não importado). */
export function ehPrincipal(urlDoModulo) {
  if (!process.argv[1]) return false;
  const normalizar = (c) => (process.platform === 'win32' ? resolve(c).toLowerCase() : resolve(c));
  return normalizar(fileURLToPath(urlDoModulo)) === normalizar(process.argv[1]);
}
