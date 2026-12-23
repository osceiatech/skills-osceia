// RTK (https://github.com/rtk-ai/rtk) é obrigatório nas sessões OSCEIA: instalado, na ÚLTIMA versão e ligado ao Claude Code.
// Uso: node rtk.mjs              mostra o estado; exit 1 se faltar algo
//      node rtk.mjs --instalar   instala ou atualiza pela última release e liga ao Claude Code (rtk init -g)
//      node rtk.mjs --json       estado em JSON
// Instala sempre a última release com o SHA-256 conferido: no Linux e no macOS pelo install.sh oficial; no Windows em
// Node, com o mesmo procedimento (o install.sh exige unzip, que o Git for Windows não traz).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { barras, ehPrincipal } from './lib.mjs';

const REPO = 'rtk-ai/rtk';
const INSTALL_SH = `https://raw.githubusercontent.com/${REPO}/refs/heads/master/install.sh`;
const CACHE = join(tmpdir(), 'osceia-rtk-ultima.json');
const CACHE_TTL_MS = 60 * 60 * 1000;
const WIN = process.platform === 'win32';
const BIN = WIN ? 'rtk.exe' : 'rtk';
const HOME = homedir();

const semver = (texto) => /(\d+)\.(\d+)\.(\d+)/.exec(texto ?? '')?.slice(1, 4).join('.') ?? null;
/** a < b em semver. */
export const menor = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

/** Versão da última release do RTK no GitHub (cache de 1 h; null se offline e sem cache). */
export async function ultimaVersao() {
  let cache = null;
  try {
    cache = JSON.parse(readFileSync(CACHE, 'utf8'));
    if (Date.now() - cache.em < CACHE_TTL_MS && cache.versao) return cache.versao;
  } catch {
    // sem cache
  }
  try {
    // Mesmo método do install.sh: o redirect de /releases/latest (sem API, sem limite de requisições).
    const r = await fetch(`https://github.com/${REPO}/releases/latest`, {
      method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(3000), headers: { 'user-agent': 'osceia-skill' },
    });
    const versao = semver(/\/tag\/([^/?#]+)/.exec(r.headers.get('location') ?? '')?.[1]);
    if (versao) {
      writeFileSync(CACHE, JSON.stringify({ versao, em: Date.now() }));
      return versao;
    }
  } catch {
    // offline ou GitHub fora: usa o cache vencido, se houver
  }
  return cache?.versao ?? null;
}

const noPath = (pasta) => (process.env.PATH ?? '').split(delimiter)
  .some((p) => barras(p).replace(/\/$/, '').toLowerCase() === barras(pasta).toLowerCase());

/** Pasta onde o install.sh deve pôr o binário: uma que o shell do Claude Code já tem no PATH. */
export function pastaDeInstalacao() {
  const bin = join(HOME, 'bin');
  const local = join(HOME, '.local', 'bin');
  if (WIN) return bin; // o Git Bash (shell do Claude Code no Windows) põe ~/bin no PATH por padrão
  if (noPath(local)) return local;
  if (noPath(bin)) return bin;
  return local;
}

/** RTK instalado: { versao, caminho, foraDoPath } ou null. */
export function rtkInstalado() {
  const r = spawnSync('rtk', ['--version'], { encoding: 'utf8', timeout: 5000 });
  if (r.status === 0 && semver(r.stdout)) return { versao: semver(r.stdout), caminho: 'rtk', foraDoPath: false };
  for (const pasta of [join(HOME, 'bin'), join(HOME, '.local', 'bin')]) {
    const caminho = join(pasta, BIN);
    if (!existsSync(caminho)) continue;
    const v = spawnSync(caminho, ['--version'], { encoding: 'utf8', timeout: 5000 });
    if (v.status === 0 && semver(v.stdout)) {
      // No Windows, ~/bin está no PATH do Git Bash mesmo quando este processo veio do PowerShell.
      const foraDoPath = !(WIN && pasta === join(HOME, 'bin')) && !noPath(pasta);
      return { versao: semver(v.stdout), caminho, foraDoPath };
    }
  }
  return null;
}

/** Integração com o Claude Code: "ok" (rtk hook claude), "legado" (rtk-rewrite.sh, exige jq) ou "ausente". */
export function integracaoClaude() {
  const pasta = process.env.CLAUDE_CONFIG_DIR || join(HOME, '.claude');
  const hooks = ['settings.json', 'settings.local.json'].map((nome) => {
    try {
      return JSON.stringify(JSON.parse(readFileSync(join(pasta, nome), 'utf8')).hooks ?? {});
    } catch {
      return '';
    }
  }).join('');
  if (hooks.includes('rtk hook claude')) return 'ok';
  if (hooks.includes('rtk-rewrite')) return 'legado';
  return 'ausente';
}

export async function estadoRtk() {
  const instalado = rtkInstalado();
  const ultima = await ultimaVersao();
  const integracao = integracaoClaude();
  const problemas = [];
  if (!instalado) problemas.push('RTK não está instalado');
  else {
    if (ultima && menor(instalado.versao, ultima)) problemas.push(`RTK ${instalado.versao} desatualizado (última: ${ultima})`);
    if (instalado.foraDoPath) problemas.push(`RTK instalado em ${barras(instalado.caminho)}, fora do PATH`);
  }
  if (integracao === 'ausente') problemas.push('RTK não está ligado ao Claude Code (falta rtk init -g)');
  if (integracao === 'legado') problemas.push('RTK ligado pelo hook antigo rtk-rewrite.sh (exige jq; no Windows não funciona) — refazer rtk init -g');
  return { instalado, ultima, integracao, problemas, ok: problemas.length === 0 };
}

/** sh do Git for Windows (o install.sh roda em sh); nos outros sistemas, o sh do PATH. */
function acharSh() {
  if (spawnSync('sh', ['-c', 'exit 0']).status === 0) return 'sh';
  const candidatos = [
    'C:/Program Files/Git/bin/sh.exe',
    'C:/Program Files/Git/usr/bin/sh.exe',
    join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Git', 'bin', 'sh.exe'),
  ];
  return candidatos.find((c) => existsSync(c)) ?? null;
}

/**
 * Windows: o install.sh exige unzip, que o Git for Windows não traz. Faz o mesmo em Node: última release,
 * SHA-256 conferido com o checksums.txt da release e extração com o tar.exe do Windows (lê .zip).
 */
async function instalarWindows(pasta) {
  if (process.arch !== 'x64') throw new Error(`não há build do RTK para Windows ${process.arch} (só x86_64).`);
  const versao = await ultimaVersao();
  if (!versao) throw new Error('não consegui descobrir a última release (sem internet?).');
  const ativo = 'rtk-x86_64-pc-windows-msvc.zip';
  const base = `https://github.com/${REPO}/releases/download/v${versao}`;
  const baixar = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(120000), headers: { 'user-agent': 'osceia-skill' } });
    if (!r.ok) throw new Error(`download falhou (${r.status}): ${url}`);
    return Buffer.from(await r.arrayBuffer());
  };
  console.log(`rtk: baixando ${ativo} da v${versao}...`);
  const [zip, checksums] = await Promise.all([baixar(`${base}/${ativo}`), baixar(`${base}/checksums.txt`)]);
  const esperado = checksums.toString('utf8').split('\n').map((l) => l.trim().split(/\s+/))
    .find(([, nome]) => nome?.replace(/^\*/, '') === ativo)?.[0];
  const obtido = createHash('sha256').update(zip).digest('hex');
  if (!esperado) throw new Error(`${ativo} não está no checksums.txt — instalação recusada.`);
  if (esperado !== obtido) throw new Error(`SHA-256 não confere (esperado ${esperado}, obtido ${obtido}) — instalação recusada.`);
  console.log('rtk: SHA-256 conferido.');

  const temp = mkdtempSync(join(tmpdir(), 'osceia-rtk-'));
  try {
    writeFileSync(join(temp, ativo), zip);
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    const r = spawnSync(tar, ['-xf', join(temp, ativo), '-C', temp, BIN], { encoding: 'utf8' });
    if (r.status !== 0 || !existsSync(join(temp, BIN))) throw new Error(`não consegui extrair o ${BIN}: ${r.stderr || r.error?.message || ''}`);
    mkdirSync(pasta, { recursive: true });
    copyFileSync(join(temp, BIN), join(pasta, BIN));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  console.log(`rtk: v${versao} instalado em ${barras(join(pasta, BIN))}.`);
}

export async function instalar() {
  const antes = await estadoRtk();
  const precisaBinario = !antes.instalado || (antes.ultima && menor(antes.instalado.versao, antes.ultima)) || antes.instalado.foraDoPath;
  if (precisaBinario && WIN) {
    try {
      await instalarWindows(pastaDeInstalacao());
    } catch (erro) {
      console.error(`rtk: ${erro.message} Nada foi ligado ao Claude Code.`);
      return 1;
    }
  } else if (precisaBinario) {
    const sh = acharSh();
    if (!sh) {
      console.error('rtk: não achei o sh (no Windows, instale o Git for Windows). Nada foi instalado.');
      return 1;
    }
    const pasta = pastaDeInstalacao();
    console.log(`rtk: instalando a última release pelo install.sh oficial em ${barras(pasta)}...`);
    const r = spawnSync(sh, ['-c', `curl -fsSL ${INSTALL_SH} | sh`], {
      stdio: 'inherit', env: { ...process.env, RTK_INSTALL_DIR: barras(pasta) },
    });
    if (r.status !== 0) {
      console.error('rtk: o install.sh falhou (mensagens acima). Nada foi ligado ao Claude Code.');
      return 1;
    }
  }
  const instalado = rtkInstalado();
  if (!instalado) {
    console.error('rtk: o binário não foi encontrado depois da instalação.');
    return 1;
  }
  if (integracaoClaude() !== 'ok') {
    console.log('rtk: ligando ao Claude Code (rtk init -g --auto-patch)...');
    // --auto-patch: sem pergunta interativa. RTK_TELEMETRY_DISABLED: não pergunta nem ativa telemetria.
    const r = spawnSync(instalado.caminho, ['init', '-g', '--auto-patch'], {
      stdio: 'inherit', env: { ...process.env, RTK_TELEMETRY_DISABLED: '1' },
    });
    if (r.status !== 0) {
      console.error('rtk: rtk init -g falhou (mensagens acima).');
      return 1;
    }
  }
  const depois = await estadoRtk();
  mostrar(depois);
  if (depois.ok) console.log('rtk: pronto. Reinicie o Claude Code para o hook valer nesta máquina.');
  return depois.ok ? 0 : 1;
}

function mostrar(estado) {
  const v = estado.instalado ? `${estado.instalado.versao}` : 'não instalado';
  console.log(`RTK: ${v} | última release: ${estado.ultima ?? 'desconhecida (offline)'} | Claude Code: ${estado.integracao}`);
  for (const p of estado.problemas) console.log(`  - ${p}`);
  if (estado.ok) console.log('RTK em dia.');
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--instalar')) {
    process.exitCode = await instalar();
  } else {
    const estado = await estadoRtk();
    if (args.includes('--json')) console.log(JSON.stringify(estado));
    else mostrar(estado);
    process.exitCode = estado.ok ? 0 : 1;
  }
}
