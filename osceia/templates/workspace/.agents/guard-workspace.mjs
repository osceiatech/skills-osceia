// Trava de implementação do workspace OSCEIA (pasta que reúne vários repositórios; .agents/workspace.config).
// Hook PreToolUse do Claude Code aberto na raiz do workspace: o .claude/settings.json de cada repositório não vale aqui,
// então este guard descobre o repositório dono do arquivo e repassa a decisão ao scripts/guard-implementacao.mjs dele.
//   - arquivo num repositório com harness: vale o guard do repositório (main, branch, pesquisa, spec);
//   - arquivo num repositório sem harness: bloqueado até rodar o bootstrap (hooks/workspace.mjs --apply da skill osceia);
//   - arquivo na raiz do workspace, fora de repositório: só .notebook/ e .agents/workspace.config (o resto é mantido pela
//     skill: código vive dentro de um repositório, com issue, branch e spec);
//   - arquivo fora do workspace: não é com este guard.
// Mantido pela skill osceia (hooks/workspace.mjs sobrescreve). Proibido editar para se liberar. Só Node: Windows, Linux e macOS.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIVRES_NA_RAIZ = ['.notebook/', '.agents/workspace.config'];

const bloquear = (motivo) => {
  console.error(`BLOQUEADO (.agents/workspace.config): ${motivo}`);
  process.exit(2);
};

/** Repositório (pasta com .git) que contém `arquivo`, subindo até a raiz do workspace; null se for da raiz. */
function repositorioDe(arquivo) {
  let pasta = dirname(arquivo);
  // relative() e não startsWith: no Windows o caminho pode vir com outra caixa (c:\ x C:\).
  const dentro = (p) => {
    const r = relative(RAIZ, p);
    return r !== '' && !r.startsWith('..') && !isAbsolute(r);
  };
  while (dentro(pasta)) {
    if (existsSync(join(pasta, '.git'))) return pasta;
    pasta = dirname(pasta);
  }
  return null;
}

let entrada = '';
process.stdin.setEncoding('utf8');
for await (const pedaco of process.stdin) entrada += pedaco;
const dados = JSON.parse(entrada || '{}');
const alvo = dados.tool_input?.file_path ?? dados.tool_input?.notebook_path;
if (!alvo) process.exit(0);

const arquivo = resolve(dados.cwd ?? RAIZ, alvo);
const rel = relative(RAIZ, arquivo);
// Fora do workspace (sobe pastas ou, no Windows, outro drive): não é com este guard.
if (rel.startsWith('..') || isAbsolute(rel)) process.exit(0);

const repo = repositorioDe(arquivo);
if (!repo) {
  const r = rel.split('\\').join('/');
  if (LIVRES_NA_RAIZ.some((p) => (p.endsWith('/') ? r.startsWith(p) : r === p))) process.exit(0);
  bloquear(`"${r}" fica na raiz do workspace, fora de repositório. Código vive num repositório (com issue, branch e spec); a configuração da raiz é mantida pela skill osceia (hooks/workspace.mjs).`);
}

const guard = join(repo, 'scripts', 'guard-implementacao.mjs');
const nome = relative(RAIZ, repo).split('\\').join('/');
if (!existsSync(guard)) {
  bloquear(`o repositório ${nome} não tem o harness OSCEIA. Rode antes o bootstrap do workspace: node "<skill osceia>/hooks/workspace.mjs" --apply.`);
}
const r = spawnSync(process.execPath, [guard, 'claude'], { cwd: repo, input: entrada, encoding: 'utf8' });
if (r.stderr) process.stderr.write(r.stderr.replace(/^BLOQUEADO \(/m, `BLOQUEADO [${nome}] (`));
process.exit(r.status ?? 2);
