// Registro do code review obrigatório (.agents/harness.config, seção 3, passo 6).
// O review fica em .specs/features/<issue>-<slug>/review.md, com a assinatura do conteúdo revisado: um hash dos arquivos
// alterados em relação à main (caminho + blob do git), sem .specs/ e .notebook/. Mudou o código depois da revisão, mudou a
// assinatura: o pre-push recusa até revisar de novo. Commit só do review.md (ou da spec) não muda a assinatura.
// Assinatura por conteúdo, e não por sha: fora do modo vibecoder quem commita é a pessoa, depois da revisão.
//   node scripts/revisao.mjs registrar                       cria/atualiza o review.md com a assinatura do que está no stage
//                                                            (git add); recusa se há mudança de código fora do stage
//   node scripts/revisao.mjs status                          diz se o stage ainda é o conteúdo revisado
//   node scripts/revisao.mjs conferir <sha> <ref> [resumo]   usado no .githooks/pre-push (acrescenta o resumo ao arquivo)
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ETAPAS = [
  { comando: '/code-review', descricao: 'nível high: bugs e regras do CLAUDE.md/AGENTS.md' },
  { comando: '/review:review', descricao: 'padrões do repositório e aderência à spec' },
  { comando: '/security-review', descricao: 'brechas de segurança, dados pessoais e vazamento' },
];
const PADRAO_BRANCH = /^(?:(feat|fix|refactor|docs|test|chore)\/)?(\d+)-[a-z0-9][a-z0-9-]*$/;
// Via expressa do harness e PR de release: sem código novo, sem spec, sem revisão.
const DISPENSADAS = [/^chore\/atualizar-harness(?:-[0-9A-Za-z.-]+)?$/, /^release-please--/];
const FORA_DA_ASSINATURA = ['.specs/', '.notebook/'];

const git = (...args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
}).trim();
const tentar = (...args) => {
  try {
    return git(...args);
  } catch {
    return '';
  }
};
const linhas = (texto) => texto.split('\n').map((l) => l.trim()).filter(Boolean);
const conta = (rel) => !FORA_DA_ASSINATURA.some((p) => rel.startsWith(p));

/** Ponto de partida da branch: merge-base com a main (remota, se houver). */
function base(ref) {
  for (const principal of ['origin/main', 'main', 'origin/master', 'master']) {
    const mb = tentar('merge-base', principal, ref);
    if (mb) return mb;
  }
  throw new Error('não achei a main para comparar (sem origin/main nem main).');
}

/** Entradas "caminho\tblob" (blob "-" quando o arquivo foi apagado) do commit `sha`, em relação à main. */
export function entradasDoCommit(sha) {
  const arquivos = linhas(git('diff', '--name-only', '--no-renames', base(sha), sha)).filter(conta);
  return arquivos.sort().map((rel) => `${rel}\t${tentar('rev-parse', '--verify', '-q', `${sha}:${rel}`) || '-'}`);
}

/**
 * Entradas do stage (index), em relação à main: é o que vai no commit. Assinar o stage, e não o working tree, deixa de fora
 * rascunhos e arquivos que não vão para o PR (o commit leva só o que está no stage).
 */
export function entradasDoStage() {
  const arquivos = linhas(git('diff', '--cached', '--name-only', '--no-renames', base('HEAD'))).filter(conta).sort();
  return arquivos.map((rel) => `${rel}\t${tentar('rev-parse', '--verify', '-q', `:${rel}`) || '-'}`);
}

/** Código fora do stage: alterado e não adicionado (a revisão viu uma versão que o commit não leva) e arquivos novos. */
export function foraDoStage() {
  return {
    alterados: linhas(git('diff', '--name-only', '--no-renames')).filter(conta),
    novos: linhas(git('ls-files', '--others', '--exclude-standard')).filter(conta),
  };
}

export const assinar = (entradas) => createHash('sha256').update(entradas.join('\n')).digest('hex');

/** Issue da branch, ou null fora do padrão <tipo>/<issue>-<slug>. */
export const issueDaBranch = (branch) => PADRAO_BRANCH.exec(branch)?.[2] ?? null;
export const dispensada = (branch) => DISPENSADAS.some((re) => re.test(branch));

/** Lê um review.md: assinatura, etapas marcadas, pendências abertas e as entradas registradas. */
export function lerRevisao(texto) {
  const t = texto.replace(/\r\n/g, '\n');
  const pendencias = /^## Pendências\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(t)?.[1] ?? '';
  return {
    assinatura: /^Assinatura:\s*`?([0-9a-f]{64})`?\s*$/m.exec(t)?.[1] ?? null,
    faltam: ETAPAS.filter((e) => !new RegExp(`^- \\[[xX]\\] \`${e.comando.replace(/[/:]/g, '\\$&')}\``, 'm').test(t))
      .map((e) => e.comando),
    abertas: linhas(pendencias.replace(/<!--[\s\S]*?-->/g, '')).filter((l) => /^- \[ \]/.test(l)),
    entradas: [...t.matchAll(/^- `([^`]+)` ([0-9a-f]{7,40}|-)$/gm)].map((m) => ({ rel: m[1], blob: m[2] })),
  };
}

/** Arquivos cuja versão difere entre o registrado no review.md e as entradas atuais. */
export function diferencas(registradas, entradas) {
  const antes = new Map(registradas.map((e) => [e.rel, e.blob]));
  const agora = new Map(entradas.map((e) => e.split('\t')).map(([rel, blob]) => [rel, blob]));
  const todos = [...new Set([...antes.keys(), ...agora.keys()])].sort();
  return todos.filter((rel) => {
    const a = antes.get(rel);
    const b = agora.get(rel);
    return !a || !b || !(b === a || (b !== '-' && a !== '-' && b.startsWith(a)));
  });
}

const blocoDeArquivos = (entradas) => entradas.map((e) => {
  const [rel, blob] = e.split('\t');
  return `- \`${rel}\` ${blob === '-' ? '-' : blob.slice(0, 12)}`;
}).join('\n');

function modelo(issue, assinatura, entradas, hoje) {
  return `# Code review · #${issue}

<!-- Gerado por scripts/revisao.mjs registrar. Não edite a assinatura nem a lista de arquivos à mão: mudou o código,
rode as revisões de novo e depois "node scripts/revisao.mjs registrar". -->

Assinatura: \`${assinatura}\`
Data: ${hoje}

## Etapas

Marque cada etapa só depois de rodá-la sobre o conteúdo desta assinatura.

${ETAPAS.map((e) => `- [ ] \`${e.comando}\` (${e.descricao})`).join('\n')}

## Achados

| Etapa | Achado | Severidade | Decisão |
|---|---|---|---|

## Pendências

<!-- Achado adiado com aceite da pessoa: "- [x] <achado> → issue #N". Achado ainda aberto: "- [ ] <achado>" (bloqueia o push). -->

Nenhuma.

## Arquivos revisados

${blocoDeArquivos(entradas)}
`;
}

/** Atualiza assinatura, data e lista de arquivos; com assinatura nova, desmarca as etapas (revisão vale para o conteúdo). */
function atualizar(texto, assinatura, entradas, hoje) {
  const anterior = lerRevisao(texto).assinatura;
  let novo = texto.replace(/\r\n/g, '\n')
    .replace(/^Assinatura:.*$/m, `Assinatura: \`${assinatura}\``)
    .replace(/^Data:.*$/m, `Data: ${hoje}`)
    .replace(/^## Arquivos revisados\s*\n[\s\S]*?(?=^## |(?![\s\S]))/m, `## Arquivos revisados\n\n${blocoDeArquivos(entradas)}\n`);
  if (anterior !== assinatura) {
    for (const e of ETAPAS) novo = novo.replace(`- [x] \`${e.comando}\``, `- [ ] \`${e.comando}\``).replace(`- [X] \`${e.comando}\``, `- [ ] \`${e.comando}\``);
  }
  return { texto: novo, mudouConteudo: anterior !== assinatura };
}

/** Pasta da spec da issue: no working tree (`sha` null) ou num commit. */
function pastaDaSpec(issue, sha = null) {
  let nomes = [];
  if (sha) nomes = linhas(tentar('ls-tree', '--name-only', `${sha}:.specs/features`));
  else if (existsSync('.specs/features')) nomes = readdirSync('.specs/features');
  return nomes.find((n) => n?.startsWith(`${issue}-`)) ?? null;
}

function branchAtual() {
  return tentar('symbolic-ref', '--short', 'HEAD') || 'HEAD';
}

function registrar() {
  const branch = branchAtual();
  const issue = issueDaBranch(branch);
  if (!issue) throw new Error(`a branch "${branch}" não segue <tipo>/<issue>-<slug>: a revisão é registrada na spec da issue.`);
  const pasta = pastaDaSpec(issue);
  if (!pasta) throw new Error(`falta a spec em .specs/features/${issue}-<slug>/ (o review.md fica junto dela).`);
  const arquivo = join('.specs', 'features', pasta, 'review.md');
  const { alterados, novos } = foraDoStage();
  if (alterados.length) {
    throw new Error(`há código alterado fora do stage: ${alterados.join(', ')}. Adicione (git add) o que vai no PR e guarde o resto (git stash) antes de registrar: a revisão vale para o que está no stage.`);
  }
  if (novos.length) console.log(`aviso: arquivo(s) novo(s) fora do stage, que NÃO entram na revisão nem no commit: ${novos.join(', ')}.`);
  const entradas = entradasDoStage();
  const assinatura = assinar(entradas);
  const hoje = new Date().toISOString().slice(0, 10);
  if (!existsSync(arquivo)) {
    writeFileSync(arquivo, modelo(issue, assinatura, entradas, hoje));
    console.log(`criado ${arquivo.split('\\').join('/')} (${entradas.length} arquivo(s)). Marque as etapas e preencha achados e pendências.`);
    return 0;
  }
  const { texto, mudouConteudo } = atualizar(readFileSync(arquivo, 'utf8'), assinatura, entradas, hoje);
  writeFileSync(arquivo, texto);
  console.log(mudouConteudo
    ? `${arquivo.split('\\').join('/')}: conteúdo novo, etapas desmarcadas. Rode as revisões de novo sobre ele e marque.`
    : `${arquivo.split('\\').join('/')}: conteúdo igual ao revisado; nada a refazer.`);
  return 0;
}

function status() {
  const issue = issueDaBranch(branchAtual());
  const pasta = issue && pastaDaSpec(issue);
  const arquivo = pasta && join('.specs', 'features', pasta, 'review.md');
  if (!arquivo || !existsSync(arquivo)) {
    console.log('sem review.md nesta branch: rode as revisões e depois "node scripts/revisao.mjs registrar".');
    return 1;
  }
  const revisao = lerRevisao(readFileSync(arquivo, 'utf8'));
  const problemas = problemasDaRevisao(revisao, entradasDoStage());
  const { alterados } = foraDoStage();
  if (alterados.length) problemas.push(`código alterado fora do stage (não revisado nem commitado): ${alterados.join(', ')}.`);
  if (!problemas.length) {
    console.log('revisão em dia com o stage.');
    return 0;
  }
  for (const p of problemas) console.log(`- ${p}`);
  return 1;
}

/** O que impede a revisão de valer para estas entradas (lista vazia: vale). */
export function problemasDaRevisao(revisao, entradas) {
  const problemas = [];
  if (!revisao.assinatura) problemas.push('review.md sem a linha "Assinatura:" (gere com "node scripts/revisao.mjs registrar").');
  else if (revisao.assinatura !== assinar(entradas)) {
    const quais = diferencas(revisao.entradas, entradas);
    problemas.push(`o código mudou depois da revisão${quais.length ? ` (${quais.slice(0, 10).join(', ')})` : ''}: revise de novo e rode "node scripts/revisao.mjs registrar".`);
  }
  if (revisao.faltam.length) problemas.push(`etapa(s) sem marcar: ${revisao.faltam.join(', ')}.`);
  if (revisao.abertas.length) problemas.push(`pendência(s) abertas: ${revisao.abertas.join(' | ')}.`);
  return problemas;
}

function conferir(sha, ref, resumo) {
  if (!ref?.startsWith('refs/heads/')) return 0; // tag ou outra ref: nada a revisar
  const branch = ref.slice('refs/heads/'.length);
  if (dispensada(branch)) {
    console.error(`revisão: dispensada na branch ${branch} (via expressa do harness ou release).`);
    return 0;
  }
  const issue = issueDaBranch(branch);
  if (!issue) return falhar(`a branch "${branch}" não segue <tipo>/<issue>-<slug>.`);
  const pasta = pastaDaSpec(issue, sha);
  const rel = pasta && `.specs/features/${pasta}/review.md`;
  const texto = rel && tentar('show', `${sha}:${rel}`);
  if (!texto) {
    return falhar(`falta o code review commitado em .specs/features/${issue}-<slug>/review.md. Rode /code-review, /review:review e /security-review, depois "node scripts/revisao.mjs registrar", marque as etapas e commite.`);
  }
  const revisao = lerRevisao(texto);
  const problemas = problemasDaRevisao(revisao, entradasDoCommit(sha));
  if (problemas.length) return falhar(`${rel}: ${problemas.join(' ')}`);
  console.error(`revisão: ok (${rel}).`);
  if (resumo) {
    appendFileSync(resumo, `\n## Code review\n\n${ETAPAS.map((e) => `- ✅ \`${e.comando}\``).join('\n')}\n\nRegistro: \`${rel}\` (assinatura \`${revisao.assinatura.slice(0, 12)}\`).\n`);
  }
  return 0;
}

function falhar(motivo) {
  console.error(`revisão: ${motivo} Push cancelado.`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [comando, ...args] = process.argv.slice(2);
  try {
    if (comando === 'registrar') process.exitCode = registrar();
    else if (comando === 'status') process.exitCode = status();
    else if (comando === 'conferir') process.exitCode = conferir(...args);
    else {
      console.error('Uso: revisao.mjs registrar | status | conferir <sha> <ref-remota> [arquivo-do-resumo]');
      process.exitCode = 2;
    }
  } catch (erro) {
    console.error(`revisão: ${erro.message}`);
    process.exitCode = 1;
  }
}
