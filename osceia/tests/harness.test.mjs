// Testes dos scripts novos da skill osceia 1.9.0: code review obrigatório, harness genérico e modo workspace.
// Rodar: node --test osceia/tests/   (só Node e git; Windows, Linux e macOS)
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = join(SKILL, 'templates', 'harness', 'scripts');
const { comandosDoConfig } = await import(new URL('../templates/harness/scripts/verificacao.mjs', import.meta.url));
const { verificarSegredos, ehEnv } = await import(new URL('../templates/harness/scripts/verificar-padroes.mjs', import.meta.url));
const { lerRevisao, problemasDaRevisao, assinar, issueDaBranch, dispensada } = await import(new URL('../templates/harness/scripts/revisao.mjs', import.meta.url));
const { ehWorkspace, osceiaStack, arquivosDoHarness, modeloDoConfig } = await import(new URL('../hooks/lib.mjs', import.meta.url));
const { workspace } = await import(new URL('../hooks/workspace.mjs', import.meta.url));

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Teste', GIT_AUTHOR_EMAIL: 'teste@example.com',
  GIT_COMMITTER_NAME: 'Teste', GIT_COMMITTER_EMAIL: 'teste@example.com',
  GIT_CONFIG_GLOBAL: join(tmpdir(), 'osceia-teste-gitconfig-inexistente'),
};
const temporarias = [];
after(() => { for (const p of temporarias) rmSync(p, { recursive: true, force: true }); });
const pastaTemporaria = () => {
  const p = mkdtempSync(join(tmpdir(), 'osceia-teste-'));
  temporarias.push(p);
  return p;
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const escrever = (arquivo, conteudo) => {
  mkdirSync(dirname(arquivo), { recursive: true });
  writeFileSync(arquivo, conteudo);
};
const node = (cwd, script, ...args) => spawnSync(process.execPath, [script, ...args], { cwd, env: ENV, encoding: 'utf8' });

/** Repositório com main e a branch feat/7-tela, spec criada e um arquivo de código alterado. */
function repoComBranch() {
  const repo = pastaTemporaria();
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'core.autocrlf', 'false');
  escrever(join(repo, 'README.md'), 'oi\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'inicial');
  git(repo, 'switch', '-q', '-c', 'feat/7-tela');
  for (const a of ['spec.md', 'design.md', 'tasks.md']) escrever(join(repo, '.specs', 'features', '7-tela', a), `# ${a}\n`);
  escrever(join(repo, 'src', 'tela.ts'), 'export const tela = 1;\n');
  return repo;
}

const marcarEtapas = (arquivo) => writeFileSync(arquivo, readFileSync(arquivo, 'utf8').replace(/^- \[ \] `/gm, '- [x] `'));
const revisao = join(SCRIPTS, 'revisao.mjs');
const REVIEW = join('.specs', 'features', '7-tela', 'review.md');

describe('revisao.mjs: code review obrigatório', () => {
  test('registrar, conferir e invalidar quando o código muda', () => {
    const repo = repoComBranch();
    // Rascunho solto (não ignorado) não entra na revisão nem no commit: não pode atrapalhar o push.
    escrever(join(repo, 'debug.log'), 'rascunho\n');
    git(repo, 'add', 'src', '.specs');
    assert.equal(node(repo, revisao, 'registrar').status, 0);
    assert.ok(existsSync(join(repo, REVIEW)));
    // Etapas sem marcar: status e conferir recusam.
    assert.equal(node(repo, revisao, 'status').status, 1);
    marcarEtapas(join(repo, REVIEW));
    assert.equal(node(repo, revisao, 'status').status, 0);

    git(repo, 'add', '.specs');
    git(repo, 'commit', '-q', '-m', 'feat(#7): tela');
    const sha = git(repo, 'rev-parse', 'HEAD');
    const resumo = join(repo, '..', `${Date.now()}-resumo.md`);
    temporarias.push(resumo);
    const ok = node(repo, revisao, 'conferir', sha, 'refs/heads/feat/7-tela', resumo);
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(readFileSync(resumo, 'utf8'), /## Code review/);

    // Commit só de .specs/ (ex.: ajuste no review.md) não invalida a assinatura.
    escrever(join(repo, '.specs', 'features', '7-tela', 'tasks.md'), '# tasks\n- [x] feita\n');
    git(repo, 'commit', '-q', '-am', 'docs(#7): tasks');
    assert.equal(node(repo, revisao, 'conferir', git(repo, 'rev-parse', 'HEAD'), 'refs/heads/feat/7-tela').status, 0);

    // Código novo depois da revisão: o push é recusado, apontando o arquivo.
    escrever(join(repo, 'src', 'tela.ts'), 'export const tela = 2;\n');
    git(repo, 'commit', '-q', '-am', 'fix(#7): muda');
    const falha = node(repo, revisao, 'conferir', git(repo, 'rev-parse', 'HEAD'), 'refs/heads/feat/7-tela');
    assert.equal(falha.status, 1);
    assert.match(falha.stderr, /src\/tela\.ts/);

    // Código alterado fora do stage: registrar recusa (a revisão veria uma versão que o commit não leva).
    escrever(join(repo, 'src', 'tela.ts'), 'export const tela = 3;\n');
    assert.equal(node(repo, revisao, 'registrar').status, 1);
    git(repo, 'checkout', '--', 'src/tela.ts');

    // Registrar de novo: conteúdo novo desmarca as etapas.
    node(repo, revisao, 'registrar');
    assert.equal(lerRevisao(readFileSync(join(repo, REVIEW), 'utf8')).faltam.length, 3);
  });

  test('sem review.md commitado, o push é recusado; via expressa e tags passam', () => {
    const repo = repoComBranch();
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'feat(#7): tela');
    const sha = git(repo, 'rev-parse', 'HEAD');
    const r = node(repo, revisao, 'conferir', sha, 'refs/heads/feat/7-tela');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /falta o code review/);
    assert.equal(node(repo, revisao, 'conferir', sha, 'refs/heads/chore/atualizar-harness-1.9.0').status, 0);
    assert.equal(node(repo, revisao, 'conferir', sha, 'refs/tags/v1.0.0').status, 0);
  });

  test('pendência aberta bloqueia; adiada (marcada) não', () => {
    const entradas = ['src/a.ts\tabc'];
    const base = `Assinatura: \`${assinar(entradas)}\`\n\n## Etapas\n\n- [x] \`/code-review\`\n- [x] \`/review:review\`\n- [x] \`/security-review\`\n\n## Pendências\n\n`;
    assert.deepEqual(problemasDaRevisao(lerRevisao(`${base}- [x] achado → issue #9\n`), entradas), []);
    assert.equal(problemasDaRevisao(lerRevisao(`${base}- [ ] achado aberto\n`), entradas).length, 1);
  });

  test('branch e dispensa', () => {
    assert.equal(issueDaBranch('feat/12-algo'), '12');
    assert.equal(issueDaBranch('main'), null);
    assert.ok(dispensada('chore/atualizar-harness-1.9.0'));
    assert.ok(dispensada('release-please--branches--main'));
    assert.ok(!dispensada('feat/12-algo'));
  });
});

describe('verificacao.mjs: comandos da seção 2 em repositório genérico', () => {
  test('lê as linhas do bloco e a dispensa', () => {
    const config = '## 2. Testes\n\n```bash\n# comentário\ndeno task test\ndeno lint   # lint\n```\n\n## 3. Fluxo\n';
    assert.deepEqual(comandosDoConfig(config).lista.map((c) => c.linha), ['deno task test', 'deno lint']);
    const vazio = '## 2. Testes\n\n```bash\n# sem-verificacao: só HTML estático\n```\n\n## 3. Fluxo\n';
    assert.equal(comandosDoConfig(vazio).lista.length, 0);
    assert.equal(comandosDoConfig(vazio).dispensa, 'só HTML estático');
  });
});

describe('verificar-padroes.mjs: segredos', () => {
  test('acha chave, JWT e .env versionado; respeita a exceção', () => {
    const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJyb2xlIjoic2VydmljZV9yb2xlIn0', 'abcdefghijklmnop'].join('.');
    assert.equal(verificarSegredos('a.ts', `const k = '${jwt}';`).length, 1);
    assert.equal(verificarSegredos('a.ts', `const k = '${jwt}'; // osceia-allow-segredo`).length, 0);
    assert.equal(verificarSegredos('b.md', ['postgres://user', 's3nha@host/db'].join(':')).length, 1);
    assert.ok(ehEnv('.env') && ehEnv('supabase/.env.local') && !ehEnv('.env.example'));
    assert.equal(verificarSegredos('a.ts', 'const ok = process.env.CHAVE;').length, 0);
    // Chave anon do Supabase e config web do Firebase são públicas: anon passa, AIza só avisa.
    const anon = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url'), 'abcdefghijklmnop'].join('.');
    assert.equal(verificarSegredos('environment.ts', `anonKey: '${anon}'`).length, 0);
    const firebase = verificarSegredos('environment.ts', `apiKey: 'AIza${'x'.repeat(35)}'`);
    assert.equal(firebase.length, 1);
    assert.equal(firebase[0].nivel, 'aviso');
  });
});

describe('modo workspace', () => {
  function montarWorkspace() {
    const raiz = pastaTemporaria();
    const novoRepo = (nome, arquivos) => {
      const repo = join(raiz, nome);
      mkdirSync(repo);
      git(repo, 'init', '-q', '-b', 'main');
      git(repo, 'remote', 'add', 'origin', `https://github.com/osceiatech/${nome}.git`);
      for (const [rel, conteudo] of Object.entries(arquivos)) escrever(join(repo, rel), conteudo);
      return repo;
    };
    const front = novoRepo('osceia-front', { 'angular.json': '{}', 'package.json': '{"name":"front","version":"1.0.0","scripts":{"test":"vitest"}}' });
    const api = novoRepo('osceia-api', { 'supabase/functions/x/index.ts': 'export {};\n' });
    mkdirSync(join(raiz, 'html-solto'));
    return { raiz, front, api };
  }

  test('detecta, aplica e separa stack completa da genérica', () => {
    const { raiz, front, api } = montarWorkspace();
    assert.ok(ehWorkspace(raiz));
    assert.ok(!ehWorkspace(front));
    assert.equal(workspace(raiz), 1); // pendências antes do --apply
    assert.equal(workspace(raiz, { apply: true }), 0);

    for (const rel of ['.agents/workspace.config', '.agents/guard-workspace.mjs', '.claude/settings.json', '.claude/CLAUDE.md', 'AGENTS.md']) {
      assert.ok(existsSync(join(raiz, rel)), rel);
    }
    const config = readFileSync(join(raiz, '.agents', 'workspace.config'), 'utf8');
    assert.match(config, /`osceia-api` \| generico \| osceiatech\/osceia-api/);
    assert.match(config, /`osceia-front` \| angular/);
    assert.doesNotMatch(config, /html-solto/);

    assert.equal(osceiaStack(front), 'angular');
    assert.equal(osceiaStack(api), 'generico');
    // Genérico: sem release-please (não tem package.json), AGENTS.md sem Angular, seção 2 com os comandos do repositório.
    assert.ok(!existsSync(join(api, 'release-please-config.json')));
    assert.ok(existsSync(join(api, 'scripts', 'revisao.mjs')));
    assert.doesNotMatch(readFileSync(join(api, 'AGENTS.md'), 'utf8'), /Angular\n/);
    assert.match(readFileSync(join(api, '.agents', 'harness.config'), 'utf8'), /sem-verificacao/);
    assert.ok(existsSync(join(front, 'release-please-config.json')));
    assert.ok(!arquivosDoHarness(api, 'generico').has('scripts/release.mjs'));
    assert.match(modeloDoConfig('generico'), /^## 3\. Fluxo/m);

    // Segunda passada: nada pendente na raiz nem faltando nos repositórios.
    assert.equal(workspace(raiz), 0);
  });

  test('guard do workspace: raiz bloqueada, repositório delegado ao guard dele', () => {
    const { raiz, api } = montarWorkspace();
    workspace(raiz, { apply: true });
    const guard = join(raiz, '.agents', 'guard-workspace.mjs');
    const tentar = (arquivo) => spawnSync(process.execPath, [guard], {
      cwd: raiz, env: ENV, encoding: 'utf8', input: JSON.stringify({ cwd: raiz, tool_input: { file_path: arquivo } }),
    });
    assert.equal(tentar(join(raiz, 'solto.ts')).status, 2);
    assert.equal(tentar(join(raiz, '.notebook', 'pesquisa.md')).status, 0);
    // Na main do repositório, o guard dele bloqueia código.
    const naMain = tentar(join(api, 'supabase', 'functions', 'x', 'index.ts'));
    assert.equal(naMain.status, 2);
    assert.match(naMain.stderr, /osceia-api/);
    // Fora do workspace: não é com ele.
    assert.equal(tentar(join(tmpdir(), 'qualquer.txt')).status, 0);
  });
});

describe('nome da instituição', () => {
  test('a skill escreve OSCEIA, nunca a sigla sem o segundo "I", nem a trata como órgão público', () => {
    const errado = /\bosce[a]\b|\bsecretari[a]\b|\.gov[.]br/i;
    const achados = readdirSync(SKILL, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && /\.(md|mjs|json|ya?ml|config)$/.test(e.name))
      .map((e) => join(e.parentPath, e.name))
      .flatMap((f) => readFileSync(f, 'utf8').split('\n').flatMap((l, i) => (errado.test(l) ? [`${f}:${i + 1}`] : [])));
    assert.deepEqual(achados, []);
  });
});
