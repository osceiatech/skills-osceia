// Liga os hooks versionados em .githooks/ (ex.: pre-push que bloqueia push na main).
// Roda no `npm install`; fora de um repositório git (ex.: pacote baixado) não faz nada.
// Também garante permissão de execução nos hooks: arquivo criado/commitado no Windows chega sem +x no Linux/macOS,
// e o git ignora hook não executável.
import { execSync } from 'node:child_process';
import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

try {
  execSync('git rev-parse --git-dir', { stdio: 'ignore' });
  execSync('git config core.hooksPath .githooks', { stdio: 'ignore' });
  if (process.platform !== 'win32' && existsSync('.githooks')) {
    for (const hook of readdirSync('.githooks')) chmodSync(join('.githooks', hook), 0o755);
  }
} catch {
  // Sem git: nada a ligar.
}
