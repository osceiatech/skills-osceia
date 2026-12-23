// SessionStart: em projeto OSCEIA (Angular, React ou repositório genérico com harness) ou num workspace OSCEIA (pasta que
// reúne vários repositórios), manda o Claude invocar a skill osceia e informa o estado do harness.
// Só Node: roda igual em Windows, Linux e macOS (sem bash, jq nem sed). Nunca falha a sessão: em erro, sai 0 sem saída.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PREFIXO_BRANCH, planejar, resumir } from './atualizar-harness.mjs';
import { faltando } from './bootstrap-harness.mjs';
import { HOOKS_DIR, barras, ehWorkspace, git, osceiaStack } from './lib.mjs';
import { estadoRtk } from './rtk.mjs';
import { estadoDoWorkspace, situacao } from './workspace.mjs';

async function lerEntrada() {
  if (process.stdin.isTTY) return {};
  let texto = '';
  process.stdin.setEncoding('utf8');
  for await (const pedaco of process.stdin) texto += pedaco;
  try {
    return JSON.parse(texto || '{}');
  } catch {
    return {};
  }
}

// Barras normais: o comando funciona colado no bash, no PowerShell e no cmd.
const cmd = (script) => `node "${barras(join(HOOKS_DIR, script))}"`;

const PAPEL_VIBECODER = 'No modo vibecoder, o agente principal ORQUESTRA (distribui as tasks entre subagentes, confere cada entrega contra o DOD, cuida de dados e segurança, garante as regras OSCEIA) e roda o CODE REVIEW obrigatório no final (/code-review, /review:review e /security-review, registrados com scripts/revisao.mjs); o code review vale também fora do vibecoder.';

/** Mensagem do RTK, quando falta algo (obrigatório: instalado, na última versão e ligado ao Claude Code). */
async function avisoRtk() {
  const rtk = await estadoRtk();
  if (rtk.ok) return '';
  return ` RTK OBRIGATÓRIO (https://github.com/rtk-ai/rtk), pendente: ${rtk.problemas.join('; ')}. ANTES da tarefa, mostre isso ao usuário e peça autorização para instalar/atualizar: ${cmd('rtk.mjs')} --instalar (install.sh oficial com a última release + rtk init -g). Depois, avise que o Claude Code precisa ser reiniciado. Sem RTK em dia, não siga com a tarefa.`;
}

/** Mensagem para um workspace OSCEIA. */
function mensagemDoWorkspace(raiz) {
  const estado = estadoDoWorkspace(raiz);
  const repos = estado.repos.map((r) => `${r.nome} (${r.stack}, ${r.branch}): ${situacao(r)}`).join('; ');
  let msg = `WORKSPACE OSCEIA detectado (pasta com vários repositórios; não é repositório git). ANTES de qualquer outra ação, invoque a skill osceia (Skill tool), rode ${cmd('workspace.mjs')} e repasse ao usuário um resumo: repositórios, branch e estado do harness de cada um e próximo passo do fluxo. Código só dentro de um repositório, com issue, branch e spec próprias. Repositórios: ${repos || 'nenhum'}.`;
  if (estado.pendente) {
    msg += ` HÁ PENDÊNCIAS no workspace (raiz ou harness dos repositórios): mostre ao usuário e PERGUNTE se aplica agora com ${cmd('workspace.mjs')} --apply (cria o que falta, nunca sobrescreve arquivo de repositório; harness desatualizado só é apontado).`;
  }
  if (estado.semGit.length) msg += ` Pastas ignoradas (sem .git): ${estado.semGit.join(', ')}.`;
  return `${msg} Pergunte também se a pessoa quer ativar o MODO VIBECODER nesta sessão. ${PAPEL_VIBECODER}`;
}

try {
  const entrada = await lerEntrada();
  const raiz = entrada.cwd && existsSync(entrada.cwd) ? entrada.cwd : process.cwd();
  const stack = osceiaStack(raiz);
  if (!stack && ehWorkspace(raiz)) {
    const msg = mensagemDoWorkspace(raiz) + await avisoRtk();
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: msg } }));
  } else if (stack) {
    const branch = git(raiz, 'symbolic-ref', '--short', 'HEAD') || '?';
    const falta = faltando(raiz);

    let msg = `PROJETO OSCEIA (${stack}) detectado (branch: ${branch}). ANTES de qualquer outra ação, invoque a skill osceia (Skill tool), rode o ciclo de verificação (${cmd('verificar-ciclo.mjs')}) e repasse ao usuário um resumo do contexto: projeto, branch atual, regras do .agents/harness.config e próximo passo do fluxo (pesquisa → grill-me → issue → branch → spec → implementação). Pergunte também se a pessoa quer ativar o MODO VIBECODER nesta sessão (o agente faz commits atômicos, push da branch e abre o PR sozinho, sem nunca se colocar como coautor; regras na seção 0 da skill osceia). ${PAPEL_VIBECODER}`;
    if (branch === 'main' || branch === 'master') msg += ` ATENÇÃO: está na ${branch} — nada é implementado aqui; só pesquisa em .notebook/.`;
    if (!existsSync(join(raiz, '.agents', 'harness.config'))) {
      // Projeto sem harness: bootstrap.
      if (falta.length) msg += ` Arquivos do harness AUSENTES: ${falta.join(' ')} — crie-os rodando ${cmd('bootstrap-harness.mjs')} (não sobrescreve nada).`;
    } else {
      // Projeto com harness: comparar com a versão da skill.
      const plano = planejar(raiz);
      if (plano.desatualizado) {
        msg += ` HARNESS DESATUALIZADO em relação à skill osceia ${plano.versao}: ${resumir(plano)}. Mostre isso ao usuário e PERGUNTE se quer atualizar agora (via expressa: branch ${PREFIXO_BRANCH}-${plano.versao}, sem issue/spec). Só com "sim": rode ${cmd('atualizar-harness.mjs')} --apply (exige working tree limpo; a partir da main cria a branch). Commit/push/PR seguem o harness.config, seção 1.`;
      }
    }

    msg += await avisoRtk();

    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: msg } }));
  }
} catch {
  // Hook de contexto: falhar aqui não pode travar a sessão.
}
process.exitCode = 0;
