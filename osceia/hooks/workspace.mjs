// Modo workspace: pasta que reúne vários repositórios OSCEIA (ex.: ~/Documents/osceia), para trabalhar em mais de um ao
// mesmo tempo. A raiz não é repositório git; cada pasta filha com .git é um repositório com o seu próprio harness.
// Uso: node workspace.mjs [--apply] [raiz]
//   (sem --apply)  mostra o estado da raiz e de cada repositório; exit 1 se faltar algo ou houver harness desatualizado.
//   --apply        cria/atualiza a raiz (.agents/, .claude/, AGENTS.md) e cria o harness que falta em cada repositório
//                  (completo em Angular/React, genérico nos demais). Nunca sobrescreve arquivo de repositório e não muda de
//                  branch: harness desatualizado é só apontado (atualiza-se pela via expressa, com o "sim" da pessoa).
// Só Node: roda igual em Windows, Linux e macOS.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { planejar } from './atualizar-harness.mjs';
import { bootstrap, faltando, repoDoGithub } from './bootstrap-harness.mjs';
import {
  HOOKS_DIR, WORKSPACE_CONFIG, WORKSPACE_DIR, barras, ehPrincipal, git, osceiaStack, paraLF, pastasFilhas, reposDoWorkspace, temGit,
} from './lib.mjs';

/** Arquivos da raiz mantidos pela skill: sobrescritos quando divergem do modelo. */
export const MANTIDOS = ['.agents/guard-workspace.mjs', '.claude/settings.json', '.claude/CLAUDE.md'];
/** Arquivos da raiz que a pessoa pode ajustar: criados só quando faltam (a tabela de repositórios é sempre refeita). */
export const CRIADOS = ['AGENTS.md', WORKSPACE_CONFIG];
const MARCA = /(<!-- repos:inicio[^\n]*-->\n)[\s\S]*?(<!-- repos:fim -->)/;

const modelo = (rel) => paraLF(readFileSync(join(WORKSPACE_DIR, rel), 'utf8'));

/** Stack de um repositório do workspace: Angular/React detectados; qualquer outro é genérico. */
const stackNoWorkspace = (repo) => {
  const stack = osceiaStack(repo);
  return stack === 'angular' || stack === 'react' ? stack : 'generico';
};

/** Estado de um repositório do workspace. */
function estadoDoRepo(repo) {
  const stack = stackNoWorkspace(repo);
  const temHarness = existsSync(join(repo, '.agents', 'harness.config'));
  let desatualizado = false;
  try {
    desatualizado = temHarness && planejar(repo).desatualizado;
  } catch {
    desatualizado = false;
  }
  return {
    nome: basename(repo),
    caminho: repo,
    stack,
    falta: faltando(repo, stack),
    temHarness,
    desatualizado,
    branch: git(repo, 'symbolic-ref', '--short', 'HEAD') ?? '?',
  };
}

/** Estado do workspace: repositórios, pastas sem git e o que falta ou diverge na raiz. */
export function estadoDoWorkspace(raiz) {
  const repos = reposDoWorkspace(raiz).map(estadoDoRepo);
  const semGit = pastasFilhas(raiz).filter((p) => !temGit(p)).map((p) => basename(p));
  const raizFalta = [...MANTIDOS, ...CRIADOS].filter((rel) => !existsSync(join(raiz, rel)));
  const raizDiverge = MANTIDOS.filter((rel) => existsSync(join(raiz, rel))
    && paraLF(readFileSync(join(raiz, rel), 'utf8')) !== modelo(rel));
  const pendente = Boolean(raizFalta.length || raizDiverge.length || repos.some((r) => r.falta.length || r.desatualizado));
  return { raiz, repos, semGit, raizFalta, raizDiverge, pendente };
}

/** Tabela de repositórios do workspace.config. */
export function tabelaDeRepos(repos) {
  const linhas = ['| Repositório | Stack | GitHub |', '|---|---|---|'];
  for (const r of repos) {
    const { org, repo, doRemoto } = repoDoGithub(r.caminho);
    linhas.push(`| \`${r.nome}\` | ${r.stack} | ${doRemoto ? `${org}/${repo}` : '(sem remoto GitHub)'} |`);
  }
  return linhas.join('\n');
}

/** Resumo de uma linha por repositório (usado no SessionStart e no relatório). */
export function situacao(r) {
  if (!r.temHarness) return 'sem harness';
  if (r.falta.length) return `faltam ${r.falta.length} arquivo(s) do harness`;
  if (r.desatualizado) return 'harness desatualizado';
  return 'harness em dia';
}

function relatar(estado) {
  console.log(`== Workspace OSCEIA: ${barras(estado.raiz)} ==`);
  if (estado.raizFalta.length) console.log(`raiz: faltam ${estado.raizFalta.join(', ')}`);
  if (estado.raizDiverge.length) console.log(`raiz: diferem da skill ${estado.raizDiverge.join(', ')}`);
  if (!estado.raizFalta.length && !estado.raizDiverge.length) console.log('raiz: em dia.');
  for (const r of estado.repos) console.log(`  ${r.nome} (${r.stack}, branch ${r.branch}): ${situacao(r)}`);
  for (const nome of estado.semGit) console.log(`  ${nome}: ignorada (sem .git; não é repositório)`);
  if (!estado.repos.length) console.log('  nenhum repositório git nas pastas filhas.');
}

/** Cria/atualiza os arquivos da raiz do workspace. */
function aplicarRaiz(raiz, repos) {
  for (const rel of MANTIDOS) {
    const destino = join(raiz, rel);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, modelo(rel));
    if (rel.endsWith('.mjs')) chmodSync(destino, 0o755);
  }
  const tabela = tabelaDeRepos(repos);
  const config = join(raiz, WORKSPACE_CONFIG);
  if (existsSync(config)) {
    const atual = paraLF(readFileSync(config, 'utf8'));
    writeFileSync(config, MARCA.test(atual) ? atual.replace(MARCA, (_, ini, fim) => `${ini}${tabela}\n${fim}`) : atual);
  } else {
    writeFileSync(config, modelo(WORKSPACE_CONFIG).replace('{{REPOS}}', () => tabela));
  }
  if (!existsSync(join(raiz, 'AGENTS.md'))) writeFileSync(join(raiz, 'AGENTS.md'), modelo('AGENTS.md'));
  console.log('raiz: .agents/, .claude/ e AGENTS.md prontos (tabela de repositórios refeita).');
}

export function workspace(raiz, { apply = false } = {}) {
  if (temGit(raiz)) {
    console.error(`workspace: ${barras(raiz)} é um repositório git, não um workspace. Use hooks/bootstrap-harness.mjs.`);
    return 1;
  }
  const estado = estadoDoWorkspace(raiz);
  relatar(estado);
  if (!apply) return estado.pendente ? 1 : 0;

  console.log('\n== aplicando ==');
  aplicarRaiz(raiz, estado.repos);
  for (const r of estado.repos.filter((x) => x.falta.length)) {
    console.log(`\n-- ${r.nome} (${r.stack}) --`);
    bootstrap(r.caminho, { stack: r.stack });
  }
  const atrasados = estado.repos.filter((r) => r.desatualizado);
  if (atrasados.length) {
    console.log('\nHarness desatualizado (não alterado aqui; atualizar pela via expressa, com o "sim" da pessoa, a partir da main limpa):');
    for (const r of atrasados) console.log(`  node "${barras(join(HOOKS_DIR, 'atualizar-harness.mjs'))}" --apply "${barras(r.caminho)}"`);
  }
  console.log('\nO harness criado nos repositórios não foi commitado: em cada um, commitar numa branch chore/atualizar-harness (a via expressa aceita só arquivos do harness).');
  return 0;
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  process.exitCode = workspace(resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd()), { apply: args.includes('--apply') });
}
