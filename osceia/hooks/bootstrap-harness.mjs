// Cria, SEM sobrescrever, os arquivos do harness OSCEIA que faltam no projeto.
// Uso: node bootstrap-harness.mjs [--check] [--generico] [raiz-do-projeto]
//   --check     só lista o que falta (exit 1 se faltar algo); não cria nada.
//   --generico  trata o repositório como de stack genérica (nem Angular nem React), mesmo fora de um workspace.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { arquivosDoHarness, ehPrincipal, git, lerPackageJson, modeloDoConfig, osceiaStack, paraLF } from './lib.mjs';

const PASTAS_DO_GUARD = ['.notebook', '.specs/features'];

/** O que falta do harness em `raiz` (arquivos, pastas terminadas em "/" e .notebook/INDEX.md), conforme a stack. */
export function faltando(raiz, stack = osceiaStack(raiz)) {
  const falta = [...arquivosDoHarness(raiz, stack).keys()].filter((rel) => !existsSync(join(raiz, rel)));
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
 * Se o workflow publica a cada push na `main`, lendo o bloco `on:` e o filtro de branches do `push`:
 * 'sim', 'nao' ou 'incerto' (gatilho que não dá para afirmar só pelo texto: a seção 6 diz "conferir").
 */
export function publicaNaMain(conteudo) {
  const indent = (l) => /^\s*/.exec(l)[0].length;
  const linhas = conteudo.replace(/\r\n/g, '\n').split('\n')
    .filter((l) => l.trim() && !/^\s*#/.test(l))
    .map((l) => l.replace(/\s+#.*$/, ''));
  const i = linhas.findIndex((l) => /^(on|"on"|'on'):/.test(l));
  if (i < 0) return 'incerto';
  const inline = linhas[i].replace(/^[^:]+:\s*/, '').trim();
  if (inline) {
    if (inline.startsWith('{')) return 'incerto';
    return inline.replace(/[[\]'"]/g, '').split(',').map((s) => s.trim()).includes('push') ? 'sim' : 'nao';
  }
  const bloco = [];
  for (const l of linhas.slice(i + 1)) {
    if (indent(l) === 0) break;
    bloco.push(l);
  }
  if (!bloco.length) return 'incerto';
  const nivel = indent(bloco[0]);
  const p = bloco.findIndex((l) => indent(l) === nivel && /^\s*push:/.test(l));
  if (p < 0) return 'nao';
  const resto = bloco[p].replace(/^\s*push:\s*/, '').trim();
  if (resto && !['{}', 'null', '~'].includes(resto)) return 'incerto';
  const filhos = [];
  for (const l of bloco.slice(p + 1)) {
    if (indent(l) <= nivel) break;
    filhos.push(l);
  }
  if (!filhos.length) return 'sim';
  const lista = (chave) => {
    const k = filhos.findIndex((l) => new RegExp(`^\\s*${chave}:`).test(l));
    if (k < 0) return null;
    const valor = filhos[k].replace(/^[^:]+:\s*/, '').trim();
    const limpar = (s) => s.trim().replace(/^['"]|['"]$/g, '');
    if (valor) return valor.replace(/[[\]]/g, '').split(',').map(limpar).filter(Boolean);
    const itens = [];
    for (const l of filhos.slice(k + 1)) {
      if (indent(l) <= indent(filhos[k]) || !/^\s*-\s/.test(l)) break;
      itens.push(limpar(l.replace(/^\s*-\s*/, '')));
    }
    return itens;
  };
  const glob = (b) => /[*?[!]/.test(b);
  const branches = lista('branches');
  const ignoradas = lista('branches-ignore');
  const outros = filhos.some((l) => /^\s*paths(-ignore)?:/.test(l));
  let resultado;
  if (branches) resultado = branches.includes('main') ? 'sim' : branches.some(glob) ? 'incerto' : 'nao';
  else if (ignoradas) resultado = ignoradas.includes('main') ? 'nao' : ignoradas.some(glob) ? 'incerto' : 'sim';
  else if (lista('tags')) resultado = 'nao';
  else resultado = 'incerto';
  // Filtro de paths: publica só quando certos arquivos mudam, não a cada push.
  return resultado === 'sim' && outros ? 'incerto' : resultado;
}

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
    if (provedor) return { tipo: 'workflow', provedor: provedor.nome, arquivo, naMain: publicaNaMain(conteudo) };
  }
  const script = Object.keys(lerPackageJson(raiz)?.scripts ?? {}).find((n) => /^deploy(:|$)/.test(n));
  if (script) return { tipo: 'manual', script };
  return { tipo: 'nenhum' };
}

/** Texto da primeira linha da seção 6 para o deploy detectado. */
export function descreverDeploy(deploy) {
  if (deploy.tipo === 'workflow') {
    const wf = `o workflow \`.github/workflows/${deploy.arquivo}\` (${deploy.provedor})`;
    if (deploy.naMain === 'sim') {
      return `Como publica: ${wf} publica a cada push na \`main\`.`
        + ' Registrar aqui se há preview de PR, o nome do secret e as variáveis de build.';
    }
    if (deploy.naMain === 'nao') {
      return `Como publica: ${wf} existe, mas não publica no push da \`main\` (desligado ou com outros gatilhos).`
        + ' Registrar aqui como se publica, por quê e quem decide mudar.';
    }
    return `Como publica: ${wf} existe; não deu para confirmar pelos gatilhos se publica a cada push na \`main\`.`
      + ' Conferir o bloco `on:` e registrar aqui.';
  }
  if (deploy.tipo === 'manual') {
    return `Como publica: manual, pela pessoa, com \`npm run ${deploy.script}\` (sem workflow de deploy).`;
  }
  return 'Como publica: ainda não definido. Descrever aqui (workflow, manual ou sem deploy), seguindo as regras abaixo.';
}

/**
 * Dono e nome do repositório no GitHub, pelo remoto `origin` (https, ssh e alias de ssh como `github.com-trabalho`).
 * Sem remoto reconhecível, a org padrão e a pasta, com `doRemoto: false` (vira pendência).
 */
export function repoDoGithub(raiz) {
  const url = git(raiz, 'remote', 'get-url', 'origin') ?? '';
  const achado = /github\.com[^:/]*[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url.trim());
  return achado
    ? { org: achado[1], repo: achado[2], doRemoto: true }
    : { org: 'osceiatech', repo: basename(resolve(raiz)), doRemoto: false };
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

/** Conteúdo do arquivo do harness `rel` para o projeto: modelo da stack, sempre em LF, com os placeholders trocados. */
function conteudoDoModelo(rel, origem, stack, valores) {
  // Sempre LF: hooks git com CRLF quebram no sh (inclusive no Git for Windows).
  const modelo = rel === '.agents/harness.config' ? modeloDoConfig(stack) : paraLF(readFileSync(origem, 'utf8'));
  return modelo.replace(
    /\{\{(PROJETO|ORG|REPO|DEPLOY|VERSAO|BOOTSTRAP_SHA|ARQUIVO_VERSAO)\}\}/g,
    (_, nome) => valores[nome],
  );
}

/**
 * Cria o harness que falta em `raiz`. `stack` força a stack (ex.: "generico" para um repositório de workspace);
 * sem ela, vale a detectada. Devolve 0, ou 1 com `check` quando falta algo.
 */
export function bootstrap(raiz, { check = false, stack = osceiaStack(raiz) } = {}) {
  if (!stack) {
    console.error(`bootstrap-harness: ${raiz} não é projeto OSCEIA (nem Angular, nem React, nem repositório de um workspace OSCEIA). Num workspace, use hooks/workspace.mjs.`);
    return 0;
  }
  const falta = faltando(raiz, stack);
  if (!falta.length) {
    console.log('harness OSCEIA completo.');
    return 0;
  }
  console.log('Faltando:');
  for (const rel of falta) console.log(`  - ${rel}`);
  if (check) return 1;

  const valores = valoresDosPlaceholders(raiz, stack);
  const modelos = arquivosDoHarness(raiz, stack);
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
      writeFileSync(destino, conteudoDoModelo(rel, modelos.get(rel), stack, valores));
      if (rel.startsWith('.githooks/')) chmodSync(destino, 0o755);
    }
  }

  // --- Pós-criação: o que dá para automatizar sem risco ---
  const pendencias = [];
  if (lerPackageJson(raiz)) ajustarPackageJson(raiz);
  else if (stack === 'generico') pendencias.push('sem package.json: ligar os hooks com "node scripts/instalar-hooks.mjs" em cada clone (não há npm install para fazer isso) e listar os comandos de verificação na seção 2 do harness.config');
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
  if (!repoDoGithub(raiz).doRemoto) {
    pendencias.push(`remoto origin não reconhecido como GitHub: ${valores.ORG}/${valores.REPO} é palpite — corrigir no passo 2 da seção 3 do harness.config`);
  }
  pendencias.push(`conferir em harness.config: repositório (${valores.ORG}/${valores.REPO}), comandos de verificação (lint? backend?) e exemplos`);
  if (stack === 'generico') pendencias.push('seção 2 do harness.config: listar os comandos de verificação do repositório (ou "# sem-verificacao: <motivo>"); sem isso o pre-push recusa');
  pendencias.push('commit é por conta da pessoa, numa branch chore/atualizar-harness (a via expressa aceita só arquivos do harness): na main o guard recusa');

  console.log('Criados.');
  console.log('Pendências:');
  for (const p of pendencias) console.log(`  - ${p}`);
  return 0;
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const raiz = resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd());
  const stack = args.includes('--generico') ? 'generico' : osceiaStack(raiz);
  process.exitCode = bootstrap(raiz, { check, stack });
}
