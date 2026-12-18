// Verificação completa antes do push (.agents/harness.config, seção 2), com resumo para o carimbo.
// Roda, nesta ordem e parando no primeiro erro: typecheck e lint (quando existem no package.json), testes e build.
// A saída de cada comando aparece na tela como sempre; o resumo (comandos, resultado, total de testes e contagem
// por arquivo) vai para o arquivo dado, que o scripts/carimbo.mjs grava na tag do carimbo.
//   node scripts/verificacao.mjs <arquivo-do-resumo>
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/**
 * Comandos da verificação para os scripts que o projeto tem.
 * Com `vitest` no script de teste, acrescenta o reporter JSON (além do padrão, que continua na tela) para contar os testes
 * por arquivo: o Vitest fora de um terminal não lista os arquivos. Com outro runner (ex.: `ng test`), só os totais do texto.
 */
export function comandos(scripts = {}, relatorioJson = null) {
  const lista = [];
  if (scripts.typecheck) lista.push({ nome: 'typecheck', args: ['run', 'typecheck'] });
  if (scripts.lint) lista.push({ nome: 'lint', args: ['run', 'lint'] });
  const testes = { nome: 'testes', args: ['test', '--', '--no-watch'] };
  if (relatorioJson && /\bvitest\b/.test(scripts.test ?? '')) {
    const caminho = process.platform === 'win32' ? `"${relatorioJson}"` : relatorioJson;
    testes.extras = ['--reporter=default', '--reporter=json', `--outputFile.json=${caminho}`];
  }
  lista.push(testes);
  lista.push({ nome: 'build', args: ['run', 'build'] });
  return lista;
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

/**
 * Lê o relatório padrão do Vitest (também usado pelo `ng test` com Vitest): total e testes por arquivo.
 * Linhas de arquivo: "✓ src/a.spec.ts (12 tests) 30ms"; total: "Tests  330 passed | 2 skipped (332)".
 * O que não reconhecer fica de fora: o resumo diz que a contagem não foi identificada.
 */
export function lerTestes(saida) {
  const texto = saida.replace(ANSI, '');
  const arquivos = new Map();
  for (const m of texto.matchAll(/^\s*[✓√✔]\s+(\S+)\s+\((\d+) tests?(?:[^)]*)\)/gm)) arquivos.set(m[1], Number(m[2]));
  const total = /^\s*Tests\s+(.+?)\s+\((\d+)\)\s*$/m.exec(texto);
  const partes = {};
  if (total) for (const p of total[1].matchAll(/(\d+)\s+(passed|failed|skipped|todo)/g)) partes[p[2]] = Number(p[1]);
  const arquivosTotal = /^\s*Test Files\s+(\d+) passed/m.exec(texto);
  return {
    total: total ? Number(total[2]) : null,
    passaram: partes.passed ?? null,
    pulados: (partes.skipped ?? 0) + (partes.todo ?? 0),
    arquivos: [...arquivos].map(([arquivo, testes]) => ({ arquivo, testes })).sort((a, b) => a.arquivo.localeCompare(b.arquivo)),
    totalDeArquivos: arquivosTotal ? Number(arquivosTotal[1]) : arquivos.size || null,
  };
}

/** Texto do resumo gravado na tag do carimbo (Markdown, para o Summary do CI). */
export function montarResumo(resultados, testes) {
  const linhas = ['## Verificação do pre-push', ''];
  for (const r of resultados) linhas.push(`- ${r.ok ? '✅' : '❌'} \`npm ${r.args.join(' ')}\` (${r.segundos}s)`);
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

/** Roda `npm <args>` mostrando a saída ao vivo (no stderr, como todo hook) e guardando-a para ler a contagem dos testes. */
function rodar({ nome, args, extras = [] }) {
  const inicio = Date.now();
  return new Promise((pronto) => {
    // shell no Windows: npm é npm.cmd.
    const filho = spawn('npm', [...args, ...extras], { shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    filho.stdout.setEncoding('utf8');
    filho.stderr.setEncoding('utf8');
    let saida = '';
    const guardar = (pedaco) => { saida += pedaco; process.stderr.write(pedaco); };
    filho.stdout.on('data', guardar);
    filho.stderr.on('data', guardar);
    filho.on('error', (erro) => { saida += String(erro); });
    filho.on('close', (codigo) => pronto({ nome, args, ok: codigo === 0, segundos: Math.round((Date.now() - inicio) / 1000), saida }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const destino = process.argv[2];
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {};
  const relatorio = join(tmpdir(), `verificacao-${process.pid}.json`);
  const resultados = [];
  let testes = null;
  for (const comando of comandos(scripts, relatorio)) {
    process.stderr.write(`\nverificação: npm ${comando.args.join(' ')}\n`);
    const r = await rodar(comando);
    resultados.push(r);
    if (comando.nome === 'testes') {
      testes = lerTestes(r.saida);
      if (existsSync(relatorio)) {
        try {
          testes = lerRelatorioJson(readFileSync(relatorio, 'utf8'));
        } catch {
          // Relatório ilegível: fica a contagem do texto.
        }
        rmSync(relatorio, { force: true });
      }
    }
    if (!r.ok) {
      console.error(`verificação: falhou: npm ${comando.args.join(' ')}. Push cancelado.`);
      process.exit(1);
    }
  }
  if (destino) writeFileSync(destino, montarResumo(resultados, testes));
}
