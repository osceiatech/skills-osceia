// Atualiza o harness OSCEIA de um projeto para a versão desta skill.
// Uso: node atualizar-harness.mjs [--apply] [--aqui] [raiz-do-projeto]
//   (sem --apply)  só mostra o que mudaria; exit 1 se o harness estiver desatualizado, 0 se em dia.
//   --apply        aplica numa branch própria, chore/atualizar-harness-<versão> (criada a partir da main),
//                  que o guard libera sem issue/spec enquanto só arquivos do harness mudarem (via expressa).
//   --aqui         aplica na branch atual, em vez de exigir main ou a branch do harness.
// O que atualiza:
//   - cria o que falta (bootstrap-harness, nunca sobrescreve);
//   - sobrescreve os arquivos de enforcement idênticos entre projetos (sync-harness);
//   - .agents/harness.config POR SEÇÃO: as seções da skill (cabeçalho, 1, 3, 4, 5) vêm do modelo; as seções do projeto
//     (2 Testes, 6 Deploy) e qualquer seção que o modelo não tem (7+) ficam como estão;
//   - acrescenta ao .gitattributes as regras do modelo que faltam.
// Não commita: o commit segue o harness.config, seção 1 (autorização ou modo vibecoder).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bootstrap, faltando, valoresDosPlaceholders } from './bootstrap-harness.mjs';
import { HOOKS_DIR, TEMPLATES_DIR, ehPrincipal, git, modeloDoConfig, osceiaStack, paraLF } from './lib.mjs';
import { divergentes, sync } from './sync-harness.mjs';

export const SECOES_DO_PROJETO = new Set(['2', '6']);
export const PREFIXO_BRANCH = 'chore/atualizar-harness';
const CONFIG = '.agents/harness.config';

export function versaoDaSkill() {
  try {
    return JSON.parse(readFileSync(join(HOOKS_DIR, '..', '.claude-plugin', 'plugin.json'), 'utf8')).version ?? 'dev';
  } catch {
    return 'dev';
  }
}

/** Divide o harness.config em preâmbulo e seções "## ...", ignorando "## " dentro de blocos de código. */
function dividir(texto) {
  const partes = [{ chave: null, linhas: [] }];
  let emCodigo = false;
  for (const linha of paraLF(texto).split('\n')) {
    if (/^\s*```/.test(linha)) emCodigo = !emCodigo;
    if (!emCodigo && linha.startsWith('## ')) {
      const titulo = linha.slice(3).trim();
      partes.push({ chave: /^(\d+)\./.exec(titulo)?.[1] ?? titulo, linhas: [] });
    }
    partes.at(-1).linhas.push(linha);
  }
  return partes.map((p) => ({ chave: p.chave, texto: p.linhas.join('\n').replace(/\n+$/, '') }));
}

/** Monta o harness.config novo: seções da skill do modelo, seções do projeto preservadas. */
export function mesclarConfig(raiz) {
  const arquivo = join(raiz, CONFIG);
  if (!existsSync(arquivo)) return null;
  const atual = readFileSync(arquivo, 'utf8');
  const stack = osceiaStack(raiz);
  const valores = valoresDosPlaceholders(raiz, stack);
  // O nome do projeto pode ter sido ajustado à mão no título: preservar.
  const projeto = /^# Regras do agente · OSCEIA (.+)$/m.exec(atual)?.[1]?.trim() ?? valores.PROJETO;
  // Em stack genérica, a seção 2 do modelo é a dos comandos do próprio repositório (só para apontar diferença: é do projeto).
  const modelo = modeloDoConfig(stack)
    .replace(/\{\{PROJETO\}\}/g, projeto)
    .replace(/\{\{(ORG|REPO|DEPLOY)\}\}/g, (_, nome) => valores[nome]);

  const doProjeto = dividir(atual);
  const doModelo = dividir(modelo);
  const achar = (chave) => doProjeto.find((s) => s.chave === chave);
  const substituidas = [];
  const revisar = [];
  const saida = doModelo.map((secao) => {
    const existente = achar(secao.chave);
    const nome = secao.chave === null ? 'cabeçalho' : `seção ${secao.texto.split('\n')[0].slice(3)}`;
    if (secao.chave !== null && SECOES_DO_PROJETO.has(secao.chave) && existente) {
      if (existente.texto !== secao.texto) revisar.push(nome);
      return existente.texto;
    }
    if (existente?.texto !== secao.texto) substituidas.push(nome);
    return secao.texto;
  });
  const chavesDoModelo = new Set(doModelo.map((s) => s.chave));
  for (const secao of doProjeto) if (!chavesDoModelo.has(secao.chave)) saida.push(secao.texto);

  const texto = `${saida.join('\n\n')}\n`;
  return { texto, mudou: texto !== paraLF(atual), substituidas, revisar };
}

/** Regras do .gitattributes do modelo que faltam no projeto. */
function regrasGitattributes(raiz) {
  const arquivo = join(raiz, '.gitattributes');
  if (!existsSync(arquivo)) return []; // o bootstrap cria o arquivo inteiro
  const atuais = new Set(paraLF(readFileSync(arquivo, 'utf8')).split('\n').map((l) => l.trim()));
  return paraLF(readFileSync(join(TEMPLATES_DIR, '.gitattributes'), 'utf8'))
    .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !atuais.has(l));
}

/** O que a atualização mudaria em `raiz`. */
export function planejar(raiz) {
  const config = mesclarConfig(raiz);
  const plano = {
    versao: versaoDaSkill(),
    criar: faltando(raiz),
    enforcement: divergentes(raiz),
    config,
    gitattributes: regrasGitattributes(raiz),
  };
  plano.desatualizado = Boolean(plano.criar.length || plano.enforcement.length || config?.mudou || plano.gitattributes.length);
  return plano;
}

/** Resumo de uma linha (usado no SessionStart). */
export function resumir(plano) {
  const itens = [];
  if (plano.criar.length) itens.push(`criar ${plano.criar.join(', ')}`);
  if (plano.enforcement.length) itens.push(`atualizar ${plano.enforcement.join(', ')}`);
  if (plano.config?.mudou) itens.push(`${CONFIG} (${plano.config.substituidas.join('; ')})`);
  if (plano.gitattributes.length) itens.push(`.gitattributes (+${plano.gitattributes.length} regra(s))`);
  return itens.join(' | ');
}

function mostrar(plano) {
  if (!plano.desatualizado) {
    console.log(`harness OSCEIA em dia com a skill ${plano.versao}.`);
  } else {
    console.log(`harness OSCEIA desatualizado em relação à skill ${plano.versao}:`);
    for (const rel of plano.criar) console.log(`  + criar      ${rel}`);
    for (const rel of plano.enforcement) console.log(`  ~ atualizar  ${rel}`);
    if (plano.config?.mudou) console.log(`  ~ ${CONFIG}: ${plano.config.substituidas.join('; ')}`);
    for (const regra of plano.gitattributes) console.log(`  + .gitattributes: ${regra}`);
  }
  if (plano.config?.revisar.length) {
    console.log(`  (não alterado, é do projeto) ${CONFIG}: ${plano.config.revisar.join('; ')} difere(m) do modelo — revisar à mão se fizer sentido.`);
  }
}

/** Garante a branch certa antes de aplicar. Devolve a mensagem de erro, ou null se pode seguir. */
function prepararBranch(raiz, plano, aqui) {
  if (git(raiz, 'rev-parse', '--git-dir') === null) return null; // sem git: aplica no lugar
  if (git(raiz, 'status', '--porcelain')) {
    return 'há mudanças não commitadas. Commite ou guarde (git stash) antes, para a atualização do harness ficar isolada.';
  }
  const atual = git(raiz, 'symbolic-ref', '--short', 'HEAD') ?? 'HEAD';
  if (atual.startsWith(PREFIXO_BRANCH) || aqui) return null;
  if (!['main', 'master'].includes(atual)) {
    return `na branch "${atual}". Volte para a main (a atualização ganha branch própria) ou use --aqui para aplicar nesta branch.`;
  }
  const nova = `${PREFIXO_BRANCH}-${plano.versao}`;
  const ok = git(raiz, 'switch', nova) !== null || git(raiz, 'switch', '-c', nova) !== null;
  if (!ok) return `não consegui criar/trocar para a branch ${nova}.`;
  console.log(`git: branch ${nova}`);
  return null;
}

export function atualizar(raiz, { apply = false, aqui = false } = {}) {
  if (!osceiaStack(raiz)) {
    console.log('atualizar-harness: não é projeto OSCEIA (Angular, React ou repositório de workspace); nada a fazer.');
    return 0;
  }
  const plano = planejar(raiz);
  mostrar(plano);
  if (!apply) return plano.desatualizado ? 1 : 0;
  if (!plano.desatualizado) return 0;

  const erro = prepararBranch(raiz, plano, aqui);
  if (erro) {
    console.error(`atualizar-harness: ${erro}`);
    return 1;
  }
  console.log('\n== aplicando ==');
  if (plano.criar.length) bootstrap(raiz);
  sync(raiz, { apply: true });
  if (plano.config?.mudou) {
    writeFileSync(join(raiz, CONFIG), plano.config.texto);
    console.log(`${CONFIG}: seções da skill atualizadas (seções 2, 6 e 7+ preservadas).`);
  }
  if (plano.gitattributes.length) {
    const arquivo = join(raiz, '.gitattributes');
    const atual = readFileSync(arquivo, 'utf8');
    writeFileSync(arquivo, `${atual}${atual.endsWith('\n') ? '' : '\n'}${plano.gitattributes.join('\n')}\n`);
    console.log('.gitattributes: regras acrescentadas.');
  }
  console.log(`
Pronto. Revisar com git diff. Commit, push e PR seguem o harness.config, seção 1 (autorização ou modo vibecoder):
  git add -A
  git commit -m "chore(harness): atualiza harness OSCEIA para a versão ${plano.versao}"
  git push -u origin <branch>
  gh pr create --base main --title "chore(harness): atualiza harness OSCEIA para a versão ${plano.versao}"`);
  return 0;
}

if (ehPrincipal(import.meta.url)) {
  const args = process.argv.slice(2);
  const raiz = resolve(args.find((a) => !a.startsWith('--')) ?? process.cwd());
  process.exitCode = atualizar(raiz, { apply: args.includes('--apply'), aqui: args.includes('--aqui') });
}
