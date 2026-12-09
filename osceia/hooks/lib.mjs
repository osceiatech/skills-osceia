// Utilitários comuns aos hooks da skill osceia. Só Node (sem bash, jq ou sed): roda igual em Windows, Linux e macOS.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOOKS_DIR = dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_DIR = join(HOOKS_DIR, '..', 'templates', 'harness');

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

/** Detecta a stack do projeto em `raiz`: "angular", "react" ou "" (nenhuma). */
export function osceiaStack(raiz = process.cwd()) {
  if (existsSync(join(raiz, 'angular.json'))) return 'angular';
  const pkg = lerPackageJson(raiz);
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
  return 'react' in deps ? 'react' : '';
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
