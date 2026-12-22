// Compara os arquivos de enforcement do projeto com templates/harness/ e (com --apply) atualiza.
// Só toca nos arquivos que devem ser idênticos entre projetos; harness.config, AGENTS.md e
// PULL_REQUEST_TEMPLATE.md são específicos por projeto e nunca são sobrescritos aqui (o harness.config é
// atualizado por seção em atualizar-harness.mjs); release-please-config.json e .release-please-manifest.json
// também ficam de fora (versão e commit de partida de cada projeto).
// Diferença só de fim de linha (CRLF x LF) não conta como divergência; ao aplicar, grava com LF.
// Uso: node sync-harness.mjs [--apply] [raiz-do-projeto]
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TEMPLATES_DIR, ehPrincipal, paraLF } from './lib.mjs';

export const ARQUIVOS_DE_ENFORCEMENT = [
  '.githooks/pre-commit', '.githooks/commit-msg', '.githooks/pre-push',
  'scripts/carimbo.mjs', 'scripts/revisao.mjs', 'scripts/verificacao.mjs', 'scripts/guard-implementacao.mjs', 'scripts/instalar-hooks.mjs', 'scripts/verificar-padroes.mjs', 'scripts/release.mjs',
  '.claude/settings.json', '.github/workflows/ci.yml', '.github/workflows/release-please.yml', '.github/git-commit-instructions.md',
  '.github/ISSUE_TEMPLATE/bug_report.md', '.github/ISSUE_TEMPLATE/feature_request.md', '.github/ISSUE_TEMPLATE/config.yml',
];

/** Arquivos de enforcement que existem no projeto e divergem do template. */
export function divergentes(raiz) {
  return ARQUIVOS_DE_ENFORCEMENT.filter((rel) => {
    const destino = join(raiz, rel);
    return existsSync(destino)
      && paraLF(readFileSync(destino, 'utf8')) !== paraLF(readFileSync(join(TEMPLATES_DIR, rel), 'utf8'));
  });
}

export function sync(raiz, { apply = false } = {}) {
  const lista = divergentes(raiz);
  for (const rel of lista) {
    console.log(`diverge: ${rel}`);
    if (apply) {
      const destino = join(raiz, rel);
      writeFileSync(destino, paraLF(readFileSync(join(TEMPLATES_DIR, rel), 'utf8')));
      if (rel.startsWith('.githooks/')) chmodSync(destino, 0o755);
      console.log('  atualizado');
    }
  }
  if (!lista.length) console.log('enforcement em dia com os templates.');
  return 0;
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  process.exitCode = sync(resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd()), { apply: args.includes('--apply') });
}
