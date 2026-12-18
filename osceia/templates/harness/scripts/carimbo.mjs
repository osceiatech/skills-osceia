// Carimbo de verificação: prova de que a verificação passou no commit exato que vai para o PR, e o que ela verificou.
// O carimbo é a ref `refs/verificacoes/<sha>` no remoto, criada pelo hook .githooks/pre-push só depois de typecheck, lint,
// testes e build passarem (scripts/verificacao.mjs). Ela aponta para uma tag anotada cuja mensagem é o resumo da
// verificação: comandos e resultado, total de testes e contagem por arquivo. Commit novo = sha novo = novo push = nova verificação.
//   node scripts/carimbo.mjs gerar <sha> <remoto> [arquivo-do-resumo]   grava no remoto (chamado pelo pre-push)
//   node scripts/carimbo.mjs mostrar [remoto]                          confere e mostra o carimbo do HEAD (npm run carimbo)
//   node scripts/carimbo.mjs conferir <sha> [remoto]                   usado no ci.yml (escreve o resumo no Summary do job)
// Carimbo antigo (ref apontando direto para o commit, sem resumo) continua válido: só não tem detalhes.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const git = (args, entrada) => execFileSync('git', args, {
  encoding: 'utf8',
  input: entrada,
  stdio: [entrada === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
}).trim();
const refDe = (sha) => `refs/verificacoes/${sha}`;

/** Cria a tag anotada (sem ref local) com o resumo e devolve o sha do objeto. */
function criarTag(sha, resumo) {
  const quem = git(['var', 'GIT_COMMITTER_IDENT']);
  const corpo = resumo.trim() || 'Verificação do pre-push: passou (sem resumo).';
  return git(['mktag'], `object ${sha}\ntype commit\ntag verificacao-${sha.slice(0, 12)}\ntagger ${quem}\n\n${corpo}\n`);
}

/**
 * Lê o carimbo do commit no remoto. Devolve null sem carimbo; { valido: false } se a ref não aponta para o commit;
 * { valido: true, resumo } com o texto da tag (null no carimbo antigo, sem resumo).
 */
function lerCarimbo(remoto, sha) {
  if (!git(['ls-remote', remoto, refDe(sha)])) return null;
  // Em clone raso (checkout do CI) o fetch precisa ser raso também; em clone completo, nunca (viraria raso).
  const raso = git(['rev-parse', '--is-shallow-repository']) === 'true';
  git(['fetch', '--quiet', '--no-tags', ...(raso ? ['--depth=1'] : []), remoto, refDe(sha)]);
  if (git(['rev-parse', 'FETCH_HEAD^{commit}']) !== sha) return { valido: false };
  if (git(['cat-file', '-t', 'FETCH_HEAD']) !== 'tag') return { valido: true, resumo: null };
  const tag = git(['cat-file', '-p', 'FETCH_HEAD']);
  return { valido: true, resumo: tag.slice(tag.indexOf('\n\n') + 2).trim() };
}

function relatar(sha, carimbo) {
  const texto = carimbo.resumo ?? 'Carimbo sem resumo (gravado por um harness anterior à skill osceia 1.8.0).';
  console.log(`Carimbo válido para ${sha.slice(0, 7)}: ${refDe(sha)}\n\n${texto}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${texto}\n\nCommit \`${sha}\`.\n`);
}

const [comando, arg1, arg2, arg3] = process.argv.slice(2);

try {
  if (comando === 'gerar') {
    // O que se empurra pode ser uma tag anotada: o carimbo é sempre do commit para onde ela aponta.
    const sha = git(['rev-parse', '--verify', '--quiet', `${arg1}^{commit}`]);
    if (git(['ls-remote', arg2, refDe(sha)])) {
      // Sem push forçado: o carimbo existente do mesmo commit fica (o remoto pode proibir reescrever refs/verificacoes/*).
      console.log(`Carimbo já existe no remoto: ${refDe(sha)}`);
    } else {
      const resumo = arg3 && existsSync(arg3) ? readFileSync(arg3, 'utf8') : '';
      git(['push', '--no-verify', '--quiet', arg2, `${criarTag(sha, resumo)}:${refDe(sha)}`]);
      console.log(`Carimbo gravado no remoto: ${refDe(sha)}`);
    }
  } else if (comando === 'mostrar' || comando === 'conferir') {
    const sha = comando === 'mostrar' ? git(['rev-parse', 'HEAD']) : arg1;
    const remoto = (comando === 'mostrar' ? arg1 : arg2) ?? 'origin';
    const carimbo = lerCarimbo(remoto, sha);
    if (!carimbo?.valido) {
      console.error(carimbo
        ? `O carimbo de ${sha.slice(0, 7)} não aponta para esse commit. Não crie refs/verificacoes/* à mão: faça o push pelo hook.`
        : `Sem carimbo para o commit ${sha.slice(0, 7)}. Faça o push da branch pelo hook (.githooks/pre-push), que roda a verificação. Commit novo exige novo push.`);
      process.exit(1);
    }
    relatar(sha, carimbo);
  } else {
    console.error('Uso: carimbo.mjs gerar <sha> <remoto> [resumo] | mostrar [remoto] | conferir <sha> [remoto]');
    process.exit(2);
  }
} catch (erro) {
  console.error(erro.stderr?.toString() || erro.message);
  process.exit(1);
}
