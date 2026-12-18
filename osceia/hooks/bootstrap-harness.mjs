// Cria, SEM sobrescrever, os arquivos do harness OSCEA que faltam no projeto.
// Uso: node bootstrap-harness.mjs [--check] [raiz-do-projeto]
//   --check  só lista o que falta (exit 1 se faltar algo); não cria nada.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { TEMPLATES_DIR, ehPrincipal, git, lerPackageJson, osceiaStack, paraLF } from './lib.mjs';

const PASTAS_DO_GUARD = ['.notebook', '.specs/features'];

/** Lista recursiva dos arquivos de `pasta`, relativos a ela e com barras normais. */
function listarArquivos(pasta, prefixo = '') {
  return readdirSync(join(pasta, prefixo), { withFileTypes: true }).flatMap((item) => {
    const rel = prefixo ? `${prefixo}/${item.name}` : item.name;
    return item.isDirectory() ? listarArquivos(pasta, rel) : [rel];
  });
}

/** O que falta do harness em `raiz` (arquivos, pastas terminadas em "/" e .notebook/INDEX.md). */
export function faltando(raiz) {
  const falta = listarArquivos(TEMPLATES_DIR).filter((rel) => !existsSync(join(raiz, rel)));
  for (const pasta of PASTAS_DO_GUARD) if (!existsSync(join(raiz, pasta))) falta.push(`${pasta}/`);
  if (!existsSync(join(raiz, '.notebook', 'INDEX.md'))) falta.push('.notebook/INDEX.md');
  return falta;
}

/** Provedores de deploy reconhecidos num workflow, pelo conteúdo do arquivo. */
const PROVEDORES = [
  { nome: 'Azure Static Web Apps', marca: /Azure\/static-web-apps-deploy|azure-static-web-apps/i },
  { nome: 'Firebase Hosting', marca: /FirebaseExtended\/action-hosting-deploy|firebase(-tools)?\s+deploy/i },
];

/**
 * Como o projeto publica: workflow de um provedor conhecido, script manual de deploy ou nada.
 * Não exige provedor nenhum: o resultado só descreve o que existe (seção 6 do harness.config).
 */
export function detectarDeploy(raiz) {
  const pasta = join(raiz, '.github', 'workflows');
  const workflows = existsSync(pasta) ? readdirSync(pasta).filter((n) => /\.ya?ml$/.test(n)).sort() : [];
  for (const arquivo of workflows) {
    const conteudo = readFileSync(join(pasta, arquivo), 'utf8');
    const provedor = PROVEDORES.find((p) => p.marca.test(conteudo));
    // Gatilho de push ativo (linhas comentadas não contam): workflow desligado só roda à mão (workflow_dispatch).
    const ativo = conteudo.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    if (provedor) return { tipo: 'workflow', provedor: provedor.nome, arquivo, noPush: /^\s*push:/m.test(ativo) };
  }
  const script = Object.keys(lerPackageJson(raiz)?.scripts ?? {}).find((n) => /^deploy(:|$)/.test(n));
  if (script) return { tipo: 'manual', script };
  return { tipo: 'nenhum' };
}

/** Texto da primeira linha da seção 6 para o deploy detectado. */
export function descreverDeploy(deploy) {
  if (deploy.tipo === 'workflow' && !deploy.noPush) {
    return `Como publica: o workflow \`.github/workflows/${deploy.arquivo}\` (${deploy.provedor}) existe, mas não roda no push da`
      + ' `main`: só à mão (desligado). Registrar aqui por quê e quem decide religar.';
  }
  if (deploy.tipo === 'workflow') {
    return `Como publica: o workflow \`.github/workflows/${deploy.arquivo}\` publica no ${deploy.provedor} a cada push na \`main\`.`
      + ' Registrar aqui se há preview de PR, o nome do secret e as variáveis de build.';
  }
  if (deploy.tipo === 'manual') {
    return `Como publica: manual, pela pessoa, com \`npm run ${deploy.script}\` (sem workflow de deploy).`;
  }
  return 'Como publica: ainda não definido. Descrever aqui (workflow, manual ou sem deploy), seguindo as regras abaixo.';
}

/** Dono e nome do repositório no GitHub, pelo remoto `origin`; sem remoto, a pasta e a org padrão. */
function repoDoGithub(raiz) {
  const url = git(raiz, 'remote', 'get-url', 'origin') ?? '';
  const achado = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return achado ? { org: achado[1], repo: achado[2] } : { org: 'osceiatech', repo: basename(resolve(raiz)) };
}

export function valoresDosPlaceholders(raiz, stack = osceiaStack(raiz)) {
  const { org, repo } = repoDoGithub(raiz);
  const semPrefixo = repo.replace(/^osceia-/, '');
  return {
    PROJETO: semPrefixo.charAt(0).toUpperCase() + semPrefixo.slice(1),
    ORG: org,
    REPO: repo,
    DEPLOY: descreverDeploy(detectarDeploy(raiz)),
    VERSAO: lerPackageJson(raiz)?.version ?? '0.0.0',
    BOOTSTRAP_SHA: git(raiz, 'rev-parse', '--verify', '-q', 'origin/main') || git(raiz, 'rev-parse', '--verify', '-q', 'HEAD') || '',
    ARQUIVO_VERSAO: stack === 'angular' ? 'src/app/core/versao.ts' : 'src/versao.ts',
  };
}

/** Acrescenta scripts ao package.json preservando indentação e fim de linha do arquivo. */
function ajustarPackageJson(raiz) {
  const arquivo = join(raiz, 'package.json');
  const original = readFileSync(arquivo, 'utf8');
  const pkg = JSON.parse(original.replace(/^﻿/, ''));
  pkg.scripts ??= {};
  const feitos = [];
  if (!String(pkg.scripts.prepare ?? '').includes('instalar-hooks')) {
    pkg.scripts.prepare = 'node scripts/instalar-hooks.mjs';
    pkg.scripts.carimbo = 'node scripts/carimbo.mjs mostrar';
    feitos.push('scripts prepare e carimbo adicionados');
  }
  if (!pkg.scripts['release:pr']) {
    pkg.scripts['release:pr'] = 'node scripts/release.mjs';
    feitos.push('script release:pr adicionado');
  }
  if (!feitos.length) return;
  const indent = /^[ \t]+(?=")/m.exec(original)?.[0] ?? '  ';
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(arquivo, (JSON.stringify(pkg, null, indent) + '\n').replace(/\n/g, eol));
  for (const f of feitos) console.log(`package.json: ${f}.`);
}

export function bootstrap(raiz, { check = false } = {}) {
  const stack = osceiaStack(raiz);
  if (!stack) {
    console.error(`bootstrap-harness: ${raiz} não é um projeto Angular nem React (sem angular.json nem react no package.json).`);
    return 0;
  }
  const falta = faltando(raiz);
  if (!falta.length) {
    console.log('harness OSCEA completo.');
    return 0;
  }
  console.log('Faltando:');
  for (const rel of falta) console.log(`  - ${rel}`);
  if (check) return 1;

  const valores = valoresDosPlaceholders(raiz, stack);
  for (const rel of falta) {
    const destino = join(raiz, rel);
    if (rel.endsWith('/')) {
      mkdirSync(destino, { recursive: true });
    } else if (rel === '.notebook/INDEX.md') {
      mkdirSync(dirname(destino), { recursive: true });
      const hoje = new Date().toISOString().slice(0, 10);
      writeFileSync(destino, `# .notebook\n> Project intelligence — read before every mission\n\nLast updated: ${hoje}\n`);
    } else {
      mkdirSync(dirname(destino), { recursive: true });
      // Sempre LF: hooks git com CRLF quebram no sh (inclusive no Git for Windows).
      const conteudo = paraLF(readFileSync(join(TEMPLATES_DIR, rel), 'utf8')).replace(
        /\{\{(PROJETO|ORG|REPO|DEPLOY|VERSAO|BOOTSTRAP_SHA|ARQUIVO_VERSAO)\}\}/g,
        (_, nome) => valores[nome],
      );
      writeFileSync(destino, conteudo);
      if (rel.startsWith('.githooks/')) chmodSync(destino, 0o755);
    }
  }

  // --- Pós-criação: o que dá para automatizar sem risco ---
  const pendencias = [];
  if (lerPackageJson(raiz)) ajustarPackageJson(raiz);
  else pendencias.push('adicionar em package.json: "prepare": "node scripts/instalar-hooks.mjs", "carimbo": "node scripts/carimbo.mjs mostrar" e "release:pr": "node scripts/release.mjs"');

  if (falta.includes('release-please-config.json')) {
    if (!valores.BOOTSTRAP_SHA) pendencias.push('release-please-config.json: preencher bootstrap-sha (sem commit na origin/main)');
    pendencias.push(`versionamento: criar ${valores.ARQUIVO_VERSAO} e mostrar a versão na tela (references/versionamento.md)`);
    if (valores.VERSAO.startsWith('0.')) pendencias.push('versionamento: projeto já em produção? mergear o PR que traz o versionamento com --body "Release-As: 1.0.0"');
  }
  if (git(raiz, 'rev-parse', '--git-dir') !== null) {
    if (git(raiz, 'config', 'core.hooksPath', '.githooks') !== null) console.log('git: core.hooksPath = .githooks');
    if (falta.some((rel) => rel.startsWith('.githooks/'))) {
      pendencias.push('ao commitar os hooks, marcar como executáveis para Linux/macOS: git add --chmod=+x .githooks/*');
    }
  }
  const ler = (rel) => (existsSync(join(raiz, rel)) ? readFileSync(join(raiz, rel), 'utf8') : '');
  if (!ler('AGENTS.md').includes('harness.config')) pendencias.push("AGENTS.md existente não cita .agents/harness.config — acrescentar a seção 'Regras do agente (harness)'");
  if (!ler('.gitattributes').includes('.githooks/')) pendencias.push('.gitattributes existente sem a regra ".githooks/* text eol=lf" — acrescentar (hooks com CRLF quebram no Windows)');
  const deploy = detectarDeploy(raiz);
  if (deploy.tipo === 'nenhum') {
    pendencias.push('deploy não identificado (nem workflow de provedor conhecido nem script deploy*): descrever na seção 6 do harness.config como o projeto publica (references/deploy.md)');
  } else {
    pendencias.push(`deploy identificado (${deploy.tipo === 'workflow' ? `${deploy.provedor}, ${deploy.arquivo}` : `npm run ${deploy.script}`}): conferir a seção 6 contra as regras de references/deploy.md`);
  }
  pendencias.push(`conferir em harness.config: repositório (${valores.ORG}/${valores.REPO}), comandos de verificação (lint? backend?) e exemplos`);
  pendencias.push('commit é por conta da pessoa: o agente não commita');

  console.log('Criados.');
  console.log('Pendências:');
  for (const p of pendencias) console.log(`  - ${p}`);
  return 0;
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const raiz = resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd());
  process.exitCode = bootstrap(raiz, { check });
}
