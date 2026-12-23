# Hooks e Harness — Angular OSCEIA

Duas camadas, com papéis diferentes:

| Camada | Onde vive | Natureza |
|---|---|---|
| **Hooks da skill** (`hooks/`) | `~/.agents/skills/osceia/hooks/` + ativação em `~/.claude/settings.json` | Contexto e bootstrap, por máquina |
| **Harness do projeto** (`templates/harness/`) | Versionado em cada repositório | **Bloqueante**, vale para toda a equipe e todo agente |

Os antigos hooks de aviso (`feature-spec-check`, `ts-edit-counter`, `commit-size-check`,
`session-summary`) foram **removidos**: o guard do projeto passou a bloquear de verdade o que
eles só avisavam.

---

## Hooks da skill

| Script | Evento | O que faz |
|---|---|---|
| `session-start.mjs` | `SessionStart` | Em projeto Angular (`angular.json`), React ou genérico (com `.agents/harness.config` ou dentro de um workspace), manda o Claude invocar a skill `osceia`, repassar o contexto (projeto, branch, passo do fluxo), criar o que faltar do harness e, se ele estiver desatualizado, perguntar se atualiza |
| `atualizar-harness.mjs [--apply] [--aqui] [raiz]` | pela skill, com "sim" da pessoa | Sem `--apply`, mostra o que mudaria (exit 1 se desatualizado). Com `--apply`: exige working tree limpo, cria a branch `chore/atualizar-harness-<versão>` a partir da `main` (via expressa do guard: só arquivos do harness, sem issue/spec), cria o que falta, sobrescreve o enforcement, atualiza o `harness.config` por seção (cabeçalho, 1, 3, 4, 5 da skill; 2, 6 e 7+ preservadas) e acrescenta regras ao `.gitattributes`. Não commita |
| `rtk.mjs [--instalar] [--json]` | SessionStart, ciclo e pela skill | Exige o [RTK](https://github.com/rtk-ai/rtk) instalado, na **última release** (consulta o redirect de `/releases/latest`, cache de 1 h) e ligado ao Claude Code (`rtk hook claude`). `--instalar` (com autorização da pessoa) instala a última release com SHA-256 conferido — `install.sh` oficial em `~/.local/bin` no Linux/macOS; no Windows em Node (o `install.sh` exige `unzip`, ausente no Git for Windows), extraindo com o `tar.exe` do sistema para `~/bin` — e `rtk init -g --auto-patch` sem telemetria |
| `workspace.mjs [--apply] [raiz]` | SessionStart (relatório) e pela skill, com "sim" da pessoa | Modo workspace (pasta com vários repositórios OSCEIA): relatório da raiz e de cada repositório; `--apply` cria a raiz (`.agents/workspace.config`, guard, `.claude/`, `AGENTS.md`) e o harness que falta em cada repositório, sem sobrescrever nem trocar de branch (`references/workspace.md`) |
| `bootstrap-harness.mjs [--check] [--generico] [raiz]` | manual / pela skill | Cria, **sem sobrescrever**, os arquivos do harness a partir de `templates/harness/` (em stack genérica, com `templates/generico/` e a seção 2 de `templates/secao-2-generico.md`, sem release-please quando não há `package.json`); adiciona `prepare`/`carimbo`/`release:pr` ao `package.json`; liga `core.hooksPath`; lista pendências manuais |
| `sync-harness.mjs [--apply] [raiz]` | manual | Mostra (ou aplica) divergências dos arquivos de enforcement idênticos entre projetos (guard, carimbo, hooks git, ci.yml, templates de issue). Nunca toca em `harness.config`, `AGENTS.md` nem no template de PR |

### Windows, Linux e macOS

Os hooks da skill são **Node puro** (`.mjs`): não dependem de `bash`, `jq` nem `sed` GNU, e rodam
igual nos três sistemas — o mesmo comando serve no bash, no PowerShell e no cmd. O único requisito
é o `node` no `PATH` (já exigido por qualquer projeto Angular/React). Os antigos `.sh` foram removidos:
no Windows eles falhavam em silêncio (sem `jq`, o `SessionStart` não gerava saída e a skill não era chamada).

Cuidados que o harness já toma:

- **Fim de linha:** `.gitattributes` (no repositório da skill e no template do projeto) força LF nos
  hooks git — com `core.autocrlf=true` o Git do Windows os converteria para CRLF e o `sh` quebraria.
  O `sync-harness` ignora diferença só de CRLF/LF.
- **Permissão de execução:** hook criado no Windows chega sem `+x` no Linux/macOS. O `npm install`
  (`scripts/instalar-hooks.mjs`) aplica `chmod 755` em `.githooks/*`; ao commitar do Windows, use
  `git add --chmod=+x .githooks/*`.
- **Caminhos:** o guard normaliza `\` para `/` (o Claude no Windows manda `C:\...\src\x.ts`).
- **npx no Windows:** `scripts/release.mjs` chama o `npx.cmd` via shell no Windows.

### Instalar pelo marketplace (recomendado)

```bash
claude plugin marketplace add osceiatech/skills-osceia
claude plugin install osceia@skills-osceia --scope user
```

O plugin traz o hook `SessionStart` (`hooks/hooks.json`), então **não** é preciso editar o
`settings.json`. Se já houver o hook manual abaixo, remova-o para o hook não rodar duas vezes.

### Ativar manualmente na máquina (`~/.claude/settings.json`)

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node ~/.agents/skills/osceia/hooks/session-start.mjs",
            "timeout": 15
          }
        ]
      }
    ]
  }
}
```

Mescle com os hooks já existentes (ex.: o `rtk hook claude` do RTK em `PreToolUse`/`Bash`, obrigatório); não substitua. Valide com
`node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" ~/.claude/settings.json`. Se o hook não aparecer, abra `/hooks` uma vez para recarregar.

---

## Harness do projeto (bloqueante)

Arquivos em `templates/harness/` (placeholders: `{{PROJETO}}`, `{{ORG}}` e `{{REPO}}` (do remoto `origin`), `{{DEPLOY}}`
(deploy detectado, seção 6), `{{VERSAO}}`, `{{BOOTSTRAP_SHA}}`, `{{ARQUIVO_VERSAO}}`):

| Arquivo | Função |
|---|---|
| `.agents/harness.config` | Regras do agente: git, testes, fluxo, `.notebook/`, issues/PRs, deploy |
| `.githooks/pre-commit` | Chama o guard: sem commit na `main`; código só com pesquisa + branch + spec |
| `.gitattributes` | Força LF em `.githooks/*` e `*.sh` (hooks com CRLF quebram no Windows) |
| `.githooks/commit-msg` | Recusa mensagem com `Co-Authored-By:` de Claude/Anthropic ou "Generated with Claude Code" |
| `.githooks/pre-push` | Bloqueia push na `main`; confere o code review (`scripts/revisao.mjs`); roda `scripts/verificacao.mjs` e os padrões; grava o carimbo com o resumo da verificação e da revisão |
| `scripts/revisao.mjs` | Code review obrigatório: `registrar` cria/atualiza `.specs/features/<issue>-<slug>/review.md` com a assinatura do conteúdo revisado; `status`; `conferir` (pre-push) recusa sem revisão, com etapa sem marcar, pendência aberta ou código diferente do revisado (`references/revisao.md`) |
| `scripts/verificacao.mjs` | Typecheck (se existir), lint (só se a seção 2 do `harness.config` listar `npm run lint`: opt-in), `npm test -- --no-watch` e build, parando no primeiro erro; escreve o resumo (comandos, total de testes e contagem por arquivo; por arquivo com Vitest, pelo reporter JSON). Sem `package.json` (genérico): as linhas do bloco de comandos da seção 2 |
| `scripts/verificar-padroes.mjs` | Padrões OSCEIA nos arquivos alterados (Angular só com `angular.json`; LGPD e `any` em qualquer stack) e varredura de segredos (chave, token, JWT, URL de banco com senha, `.env` versionado) em todo arquivo alterado |
| `scripts/guard-implementacao.mjs` | Lógica do guard (modos `commit` e `claude`) |
| `scripts/carimbo.mjs` | Gera/confere `refs/verificacoes/<sha>`: tag anotada com o resumo; `conferir` escreve o resumo no Summary do CI; aceita o carimbo antigo (ref leve) sem detalhes; não reescreve carimbo existente (sem push forçado) |
| `scripts/instalar-hooks.mjs` | `npm install` → `core.hooksPath .githooks` |
| `.claude/settings.json` | PreToolUse: bloqueia Edit/Write fora do fluxo; `attribution` vazio desliga o `Co-Authored-By`/"Generated with Claude Code" do Claude Code |
| `.github/workflows/ci.yml` | Confere carimbo, checklist, `Closes #<issue>` e reprova PR que credite Claude/IA (não roda testes); pula a branch `release-please--*` |
| `scripts/release.mjs` | `npm run release:pr`: abre/atualiza o PR de release com o login do `gh` (`references/versionamento.md`) |
| `.github/workflows/release-please.yml` | Ao mergear o PR de release, cria a tag `vX.Y.Z` e o GitHub Release (não abre PR) |
| `release-please-config.json`, `.release-please-manifest.json` | Configuração do versionamento, por projeto (o sync não compara) |
| `.github/ISSUE_TEMPLATE/*`, `PULL_REQUEST_TEMPLATE.md`, `git-commit-instructions.md` | Formatos obrigatórios |
| `AGENTS.md`, `.claude/CLAUDE.md` | Regras Angular + ponteiro para o harness |

O deploy é específico de cada projeto e **não** está nos templates: o harness não exige provedor. O `bootstrap-harness`
detecta workflow de Azure Static Web Apps ou Firebase Hosting (inclusive desligado), script `deploy*` ou nada, e descreve
na seção 6 (do projeto). Regras de segurança e eficiência e modelos de workflow: `references/deploy.md`.

Fluxo para corrigir o enforcement: alterar em `templates/harness/` → subir a versão do plugin → em cada projeto, a skill detecta e oferece `atualizar-harness.mjs --apply` (branch `chore/atualizar-harness-<versão>`, via expressa)
→ commit, push e PR pela seção 1 do `harness.config` (a regra de git vale para a própria manutenção).
