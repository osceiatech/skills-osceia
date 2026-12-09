// SessionStart: em projeto Angular ou React OSCEA, manda o Claude invocar a skill osceia
// e informa o estado do harness (branch, arquivos faltando).
// Só Node: roda igual em Windows, Linux e macOS (sem bash, jq nem sed). Nunca falha a sessão: em erro, sai 0 sem saída.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PREFIXO_BRANCH, planejar, resumir } from './atualizar-harness.mjs';
import { faltando } from './bootstrap-harness.mjs';
import { HOOKS_DIR, barras, git, osceiaStack } from './lib.mjs';
import { estadoRtk } from './rtk.mjs';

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

try {
  const entrada = await lerEntrada();
  const raiz = entrada.cwd && existsSync(entrada.cwd) ? entrada.cwd : process.cwd();
  const stack = osceiaStack(raiz);
  if (stack) {
    const branch = git(raiz, 'symbolic-ref', '--short', 'HEAD') || '?';
    const falta = faltando(raiz);
    // Barras normais: o comando funciona colado no bash, no PowerShell e no cmd.
    const cmd = (script) => `node "${barras(join(HOOKS_DIR, script))}"`;

    let msg = `PROJETO OSCEA (${stack}) detectado (branch: ${branch}). ANTES de qualquer outra ação, invoque a skill osceia (Skill tool), rode o ciclo de verificação (${cmd('verificar-ciclo.mjs')}) e repasse ao usuário um resumo do contexto: projeto, branch atual, regras do .agents/harness.config e próximo passo do fluxo (pesquisa → grill-me → issue → branch → spec → implementação). Pergunte também se a pessoa quer ativar o MODO VIBECODER nesta sessão (o agente faz commits atômicos, push da branch e abre o PR sozinho, sem nunca se colocar como coautor; regras na seção 0 da skill osceia).`;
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

    // RTK é obrigatório: instalado, na última versão e ligado ao Claude Code.
    const rtk = await estadoRtk();
    if (!rtk.ok) {
      msg += ` RTK OBRIGATÓRIO (https://github.com/rtk-ai/rtk), pendente: ${rtk.problemas.join('; ')}. ANTES da tarefa, mostre isso ao usuário e peça autorização para instalar/atualizar: ${cmd('rtk.mjs')} --instalar (install.sh oficial com a última release + rtk init -g). Depois, avise que o Claude Code precisa ser reiniciado. Sem RTK em dia, não siga com a tarefa.`;
    }

    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: msg } }));
  }
} catch {
  // Hook de contexto: falhar aqui não pode travar a sessão.
}
process.exitCode = 0;
