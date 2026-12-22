// Verificação completa antes do push (.agents/harness.config, seção 2), com resumo para o carimbo.
// Roda, nesta ordem e parando no primeiro erro: typecheck (quando existe no package.json), lint (só quando a seção 2 do
// harness.config o lista: opt-in, para um lint quebrado ou não configurado não bloquear todo push), testes e build.
// Repositório de stack genérica (nem angular.json nem react no package.json; ex.: Deno/Supabase, API Node): roda as linhas
// do bloco de comandos da seção 2, na ordem, tenha ou não package.json; o bloco vazio só passa com "# sem-verificacao: <motivo>".
// A saída de cada comando aparece na tela como sempre; o resumo (comandos, resultado, total de testes e contagem
// por arquivo) vai para o arquivo dado, que o scripts/carimbo.mjs grava na tag do carimbo.
//   node scripts/verificacao.mjs <arquivo-do-resumo>
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** O lint entra só se a lista de comandos da seção 2 do harness.config tiver `npm run lint` (linha não comentada). */
export function lintListado(harnessConfig) {
  const secao2 = /^## 2\.[\s\S]*?(?=^## \d+\.)/m.exec(harnessConfig)?.[0] ?? '';
  const blocos = [...secao2.matchAll(/^```(?:bash|sh)?\s*\n([\s\S]*?)^```/gm)].map((m) => m[1]);
  return blocos.some((bloco) => /^\s*npm run lint\b/m.test(bloco));
}

/**
 * Comandos da seção 2 para repositório sem package.json: cada linha não comentada do primeiro bloco de código,
 * e o motivo de "# sem-verificacao: <motivo>", quando o repositório não tem o que verificar (ex.: só HTML).
 */
export function comandosDoConfig(harnessConfig) {
  const secao2 = /^## 2\.[\s\S]*?(?=^## \d+\.)/m.exec(harnessConfig)?.[0] ?? '';
  const bloco = /^```(?:bash|sh)?\s*\n([\s\S]*?)^```/m.exec(secao2)?.[1] ?? '';
  const dispensa = /^\s*#\s*sem-verificacao:\s*(\S.*)$/m.exec(bloco)?.[1]?.trim() ?? null;
  // Comentário no fim da linha sai: o cmd do Windows não entende # como comentário.
  const lista = bloco.split('\n').map((l) => l.replace(/\s+#.*$/, '').trim()).filter((l) => l && !l.startsWith('#'))
    .map((linha) => ({ nome: linha, linha }));
  return { lista, dispensa };
}

/**
 * Comandos da verificação para os scripts que o projeto tem.
 * Com `vitest` no script de teste, acrescenta o reporter JSON (além do padrão, que continua na tela) para contar os testes
 * por arquivo: o Vitest fora de um terminal não lista os arquivos. Com outro runner (ex.: `ng test`), só os totais do texto.
 */
export function comandos(scripts = {}, { lint = false, relatorioJson = null } = {}) {
  const lista = [];
  if (scripts.typecheck) lista.push({ nome: 'typecheck', args: ['run', 'typecheck'] });
  if (lint && scripts.lint) lista.push({ nome: 'lint', args: ['run', 'lint'] });
  lista.push(comandoDeTestes(scripts, relatorioJson));
  lista.push({ nome: 'build', args: ['run', 'build'] });
  return lista;
}

/** Comando de testes; com Vitest e relatório pedido, acrescenta o reporter JSON. */
function comandoDeTestes(scripts, relatorioJson) {
  const testes = { nome: 'testes', args: ['test', '--', '--no-watch'] };
  if (relatorioJson && /\bvitest\b/.test(scripts.test ?? '')) {
    testes.extras = ['--reporter=default', '--reporter=json', `--outputFile.json=${relatorioJson}`];
  }
  return testes;
}

/** Contagem dos testes: do relatório JSON, se existir e for legível; senão, do texto da saída. Apaga o relatório. */
function contarTestes(saida, relatorio) {
  if (!existsSync(relatorio)) return lerTestes(saida);
  let testes;
  try {
    testes = lerRelatorioJson(readFileSync(relatorio, 'utf8'));
  } catch {
    testes = lerTestes(saida); // Relatório ilegível: fica a contagem do texto.
  }
  rmSync(relatorio, { force: true });
  return testes;
}

/**
 * Lê o relatório padrão do Vitest (também usado pelo `ng test` com Vitest): totais.
 * Total de testes: "Tests  330 passed | 2 skipped (332)". Arquivos: o número entre parênteses de "Test Files  3 passed | 1 skipped (4)".
 */
export function lerTestes(saida) {
  const texto = saida.replace(ANSI, '');
  const total = /^\s*Tests\s+(.+?)\s+\((\d+)\)\s*$/m.exec(texto);
  const partes = {};
  if (total) for (const p of total[1].matchAll(/(\d+)\s+(passed|failed|skipped|todo)/g)) partes[p[2]] = Number(p[1]);
  const arquivos = /^\s*Test Files\s+.+?\((\d+)\)\s*$/m.exec(texto);
  return {
    total: total ? Number(total[2]) : null,
    passaram: partes.passed ?? null,
    pulados: (partes.skipped ?? 0) + (partes.todo ?? 0),
    arquivos: [],
    totalDeArquivos: arquivos ? Number(arquivos[1]) : null,
  };
}

/** Lê o relatório JSON do Vitest: total e testes por arquivo (caminhos relativos à raiz, com barras normais). */
export function lerRelatorioJson(conteudo, raiz = process.cwd()) {
  const r = JSON.parse(conteudo);
  const arquivos = (r.testResults ?? []).map((t) => ({
    arquivo: relative(raiz, t.name).split('\\').join('/'),
    testes: (t.assertionResults ?? []).length,
  }));
  return {
    total: r.numTotalTests ?? null,
    passaram: r.numPassedTests ?? null,
    pulados: (r.numPendingTests ?? 0) + (r.numTodoTests ?? 0),
    arquivos: arquivos.sort((a, b) => a.arquivo.localeCompare(b.arquivo)),
    totalDeArquivos: arquivos.length || null,
  };
}

/** Texto do resumo gravado na tag do carimbo (Markdown, para o Summary do CI). */
export function montarResumo(resultados, testes) {
  const linhas = ['## Verificação do pre-push', ''];
  for (const r of resultados) linhas.push(`- ${r.ok ? '✅' : '❌'} \`${r.linha ?? `npm ${r.args.join(' ')}`}\` (${r.segundos}s)`);
  linhas.push('');
  if (testes?.total != null) {
    const pulados = testes.pulados ? `, ${testes.pulados} pulados` : '';
    const emArquivos = testes.totalDeArquivos ? `, em ${testes.totalDeArquivos} arquivos` : '';
    linhas.push(`**Testes:** ${testes.passaram ?? testes.total} passaram de ${testes.total}${pulados}${emArquivos}.`);
    if (testes.arquivos.length) {
      linhas.push('', '| Arquivo | Testes |', '|---|---:|');
      for (const a of testes.arquivos) linhas.push(`| \`${a.arquivo}\` | ${a.testes} |`);
    }
  } else {
    linhas.push('**Testes:** passaram (contagem não identificada na saída do test runner).');
  }
  return `${linhas.join('\n')}\n`;
}

/** Linha de comando para o shell do Windows (npm é npm.cmd): argumento com espaço vai entre aspas. */
const linhaDeComando = (args) => ['npm', ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');

/** Processo do comando: `npm <args>` ou, na stack genérica, a linha da seção 2 inteira no shell. */
function iniciar({ args = [], extras = [], linha }) {
  const opcoes = { stdio: ['ignore', 'pipe', 'pipe'] };
  if (linha) return spawn(linha, { ...opcoes, shell: true });
  const todos = [...args, ...extras];
  // No Windows, a linha inteira vai ao shell (sem array de argumentos, que o Node marca como DEP0190).
  return process.platform === 'win32' ? spawn(linhaDeComando(todos), { ...opcoes, shell: true }) : spawn('npm', todos, opcoes);
}

/** Roda o comando mostrando a saída ao vivo (no stderr, como todo hook) e guardando-a para ler a contagem dos testes. */
function rodar(comando) {
  const { nome, args, linha } = comando;
  const inicio = Date.now();
  return new Promise((pronto) => {
    const filho = iniciar(comando);
    filho.stdout.setEncoding('utf8');
    filho.stderr.setEncoding('utf8');
    let saida = '';
    const guardar = (pedaco) => { saida += pedaco; process.stderr.write(pedaco); };
    filho.stdout.on('data', guardar);
    filho.stderr.on('data', guardar);
    filho.on('error', (erro) => { saida += String(erro); });
    filho.on('close', (codigo) => pronto({ nome, args, linha, ok: codigo === 0, segundos: Math.round((Date.now() - inicio) / 1000), saida }));
  });
}

/** Verificação de repositório de stack genérica: comandos da seção 2. Devolve o resumo, ou null se falhou. */
async function verificarGenerico(config) {
  const { lista, dispensa } = comandosDoConfig(config);
  if (!lista.length) {
    if (dispensa) return `## Verificação do pre-push\n\nSem comandos de verificação: ${dispensa}\n`;
    console.error('verificação: a seção 2 do .agents/harness.config não lista comandos. Liste os comandos de teste/lint/build'
      + ' do repositório no bloco de código, ou escreva "# sem-verificacao: <motivo>" nele. Push cancelado.');
    return null;
  }
  const resultados = [];
  for (const comando of lista) {
    process.stderr.write(`\nverificação: ${comando.linha}\n`);
    const r = await rodar(comando);
    resultados.push(r);
    if (!r.ok) {
      console.error(`verificação: falhou: ${comando.linha}. Push cancelado.`);
      return null;
    }
  }
  return `## Verificação do pre-push\n\n${resultados.map((r) => `- ✅ \`${r.linha}\` (${r.segundos}s)`).join('\n')}\n`;
}

/** Verificação de projeto com package.json (typecheck, lint, testes, build). Devolve o resumo, ou null se falhou. */
async function verificarNode(config) {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {};
  const relatorio = join(tmpdir(), `verificacao-${process.pid}.json`);
  const resultados = [];
  let testes = null;
  for (const comando of comandos(scripts, { lint: lintListado(config), relatorioJson: relatorio })) {
    process.stderr.write(`\nverificação: npm ${comando.args.join(' ')}\n`);
    const r = await rodar(comando);
    resultados.push(r);
    if (comando.nome === 'testes') testes = contarTestes(r.saida, relatorio);
    if (!r.ok) {
      console.error(`verificação: falhou: npm ${comando.args.join(' ')}. Push cancelado.`);
      return null;
    }
  }
  return montarResumo(resultados, testes);
}

/** Angular (angular.json) ou React (react no package.json) usam os scripts npm; qualquer outra stack, a seção 2. */
export function ehGenerico(raiz = '.') {
  if (existsSync(join(raiz, 'angular.json'))) return false;
  const arquivo = join(raiz, 'package.json');
  if (!existsSync(arquivo)) return true;
  try {
    const pkg = JSON.parse(readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, ''));
    return !('react' in { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) });
  } catch {
    return true;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const destino = process.argv[2];
  const config = existsSync('.agents/harness.config') ? readFileSync('.agents/harness.config', 'utf8').replace(/\r\n/g, '\n') : '';
  const resumo = ehGenerico() ? await verificarGenerico(config) : await verificarNode(config);
  if (resumo === null) process.exit(1);
  if (destino) writeFileSync(destino, resumo);
}
