// Ciclo de verificação OSCEIA em projeto Angular, React ou repositório genérico (comandos da seção 2 do harness.config):
//   1. harness e templates presentes e RTK em dia   2. typecheck (se existir) e testes passando   3. padrões da skill respeitados
// Uso: node verificar-ciclo.mjs [--rapido] [raiz-do-projeto]
//   --rapido  pula typecheck e testes (só harness e padrões).
// Não altera arquivos nem faz commit; exit 1 se alguma etapa falhar.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bootstrap } from './bootstrap-harness.mjs';
import { TEMPLATES_DIR, ehPrincipal, lerPackageJson, osceiaStack } from './lib.mjs';
import { atualizar } from './atualizar-harness.mjs';
import { estadoRtk } from './rtk.mjs';

/** Projeto com package.json: typecheck (se existir) e testes. */
function verificarComPackageJson(raiz, scripts, { rapido, falhas }) {
  if (!rapido && scripts.typecheck) {
    // Igual ao .githooks/pre-push: o build não checa os tipos dos *.spec.ts e o Vitest transpila sem checar tipo.
    const t = spawnSync('npm run typecheck --silent', { cwd: raiz, shell: true, encoding: 'utf8' });
    console.log(`typecheck: ${t.status === 0 ? 'ok' : 'falhou'}`);
    if (t.status !== 0) {
      console.log(`${t.stdout ?? ''}${t.stderr ?? ''}`.trimEnd().split(/\r?\n/).slice(-20).join('\n'));
      falhas.push('npm run typecheck falhou');
    }
  }
  if (rapido) {
    console.log('pulado (--rapido)');
  } else if (scripts.test) {
    // shell: true para achar npm.cmd no Windows; comando em string única (sem argumentos do usuário).
    // --no-watch, igual ao .githooks/pre-push: vale para ng test (@angular/build:unit-test, que recusa --run) e para o Vitest.
    const r = spawnSync('npm test --silent -- --no-watch', { cwd: raiz, shell: true, encoding: 'utf8', env: { ...process.env, CI: 'true' } });
    const saida = `${r.stdout ?? ''}${r.stderr ?? ''}`.trimEnd().split(/\r?\n/);
    console.log(saida.slice(-20).join('\n'));
    if (r.status !== 0) falhas.push('npm test falhou');
  } else {
    falhas.push("sem script 'test' no package.json");
  }
}

/** Repositório de stack genérica (com ou sem package.json): roda os comandos da seção 2 pelo scripts/verificacao.mjs dele. */
function verificarGenerico(raiz, { rapido, falhas }) {
  const local = join(raiz, 'scripts', 'verificacao.mjs');
  if (rapido) {
    console.log('pulado (--rapido)');
  } else if (existsSync(local)) {
    const r = spawnSync(process.execPath, [local], { cwd: raiz, stdio: 'inherit' });
    if (r.status !== 0) falhas.push('verificação da seção 2 do harness.config falhou (ou não lista comandos)');
  } else {
    falhas.push('sem scripts/verificacao.mjs (harness incompleto)');
  }
}

export async function verificarCiclo(raiz, { rapido = false } = {}) {
  const stack = osceiaStack(raiz);
  if (!stack) {
    console.log('verificar-ciclo: não é projeto OSCEIA (Angular, React ou repositório de workspace); nada a verificar. Num workspace, use hooks/workspace.mjs.');
    return 0;
  }
  const falhas = [];
  console.log(`== OSCEIA: ciclo de verificação (${stack}) ==`);

  console.log('\n[1/3] Harness, templates e RTK');
  if (bootstrap(raiz, { check: true }) !== 0) {
    falhas.push('harness incompleto (rode hooks/bootstrap-harness.mjs)');
  } else if (atualizar(raiz) !== 0) {
    falhas.push('harness desatualizado (rode hooks/atualizar-harness.mjs --apply)');
  }
  const rtk = await estadoRtk();
  console.log(`RTK: ${rtk.instalado?.versao ?? 'não instalado'} (última: ${rtk.ultima ?? 'desconhecida'}; Claude Code: ${rtk.integracao})`);
  if (!rtk.ok) falhas.push(`RTK obrigatório: ${rtk.problemas.join('; ')} (rode hooks/rtk.mjs --instalar)`);

  console.log('\n[2/3] Typecheck e testes');
  const pkg = lerPackageJson(raiz);
  const scripts = pkg?.scripts ?? {};
  if (stack === 'generico') verificarGenerico(raiz, { rapido, falhas });
  else verificarComPackageJson(raiz, scripts, { rapido, falhas });

  console.log('\n[3/3] Padrões');
  const local = join(raiz, 'scripts', 'verificar-padroes.mjs');
  const padroes = existsSync(local) ? local : join(TEMPLATES_DIR, 'scripts', 'verificar-padroes.mjs');
  // Sem src/ (repositório genérico), o script varre o repositório todo; segredos valem sempre.
  const r = spawnSync(process.execPath, [padroes, '--all'], { cwd: raiz, stdio: 'inherit' });
  if (r.status !== 0) falhas.push('padrões violados (erros acima)');

  console.log();
  if (!falhas.length) {
    console.log('CICLO OK.');
    return 0;
  }
  console.log('CICLO COM FALHAS:');
  for (const f of falhas) console.log(`  - ${f}`);
  return 1;
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  process.exitCode = await verificarCiclo(resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd()), { rapido: args.includes('--rapido') });
}
