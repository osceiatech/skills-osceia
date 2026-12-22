# Modo workspace e harness genérico

## Workspace

Pasta que reúne repositórios da OSCEIA para trabalhar em vários ao mesmo tempo, por exemplo:

```
~/Documents/osceia/            ← workspace (não é repositório git)
├── .agents/workspace.config   ← regras do workspace + tabela de repositórios
├── .agents/guard-workspace.mjs
├── .claude/settings.json      ← hook PreToolUse → guard do workspace
├── .claude/CLAUDE.md          ← @../AGENTS.md
├── AGENTS.md
├── .notebook/                 ← pesquisa que atravessa repositórios (opcional)
├── osceia-admin/              ← Angular: harness completo
├── osceia-api/                ← Deno/Supabase: harness genérico
└── divulgacao-.../            ← sem .git: ignorada
```

### Detecção

A pasta é workspace quando **não** é repositório git e: já tem `.agents/workspace.config`, ou algum filho direto é
repositório da OSCEIA (remoto em `github.com/osceiatech/` ou com `.agents/harness.config`). Pasta com repositórios de
outras origens não é workspace: a skill não se impõe fora da OSCEIA.

### Comandos

```bash
node "<skill>/hooks/workspace.mjs"            # relatório; exit 1 se houver pendência
node "<skill>/hooks/workspace.mjs" --apply    # cria a raiz e o harness que falta em cada repositório
```

- A raiz: guard, `.claude/settings.json` e `.claude/CLAUDE.md` são da skill (sobrescritos); `AGENTS.md` e
  `.agents/workspace.config` só são criados (a tabela entre `<!-- repos:inicio -->` e `<!-- repos:fim -->` é refeita).
- Cada repositório: `bootstrap-harness.mjs` com a stack dele. Só cria o que falta, não troca de branch e não commita.
  Os arquivos novos entram por uma branch `chore/atualizar-harness` (via expressa: o guard aceita só arquivos do harness).
- Harness desatualizado é só apontado: `atualizar-harness.mjs --apply <repo>` a partir da `main` limpa, com o "sim" da pessoa.

### Guard do workspace

O Claude Code aberto na raiz usa o `.claude/settings.json` da raiz; o de cada repositório não vale ali. O
`guard-workspace.mjs` acha o repositório dono do arquivo (subindo até achar `.git`) e repassa a decisão ao
`scripts/guard-implementacao.mjs` dele (main, branch, pesquisa, spec). Repositório sem harness: bloqueado até o
`--apply`. Raiz fora de repositório: só `.notebook/` e `.agents/workspace.config`. Fora do workspace: não interfere.

### Trabalho em vários repositórios

Uma task que muda mais de um repositório tem issue, branch, spec, code review e PR **em cada um**, com as issues se
citando e a ordem de merge/deploy na spec. No modo vibecoder, um subagente por repositório; o agente principal
orquestra e confere o contrato entre eles (o front não supõe o que a API não garante).

## Harness genérico (repositório que não é Angular nem React)

Detectado quando o repositório tem `.agents/harness.config` ou está num workspace (ou forçado com
`bootstrap-harness.mjs --generico <repo>`). Igual ao completo, menos:

| Item | Completo (Angular/React) | Genérico |
|---|---|---|
| `AGENTS.md` | regras Angular/TS/A11y | `templates/generico/AGENTS.md` (convenções do próprio repositório, segredos, LGPD) |
| Seção 2 do `harness.config` | `npm run typecheck`, `npm test`, `npm run build` | `templates/secao-2-generico.md`: comandos do repositório, um por linha |
| `PULL_REQUEST_TEMPLATE.md` | testes/build npm, A11y | `templates/generico/.github/PULL_REQUEST_TEMPLATE.md` |
| release-please | sempre | só com `package.json` |
| Hooks git ligados por | `npm install` (`prepare`) | `node scripts/instalar-hooks.mjs`, uma vez por clone |

- O `scripts/verificacao.mjs` sem `package.json` roda cada linha não comentada do bloco de código da seção 2, no shell do
  sistema (`cmd` no Windows, `sh` no Linux): use comandos que funcionem nos dois. Comentário no fim da linha é removido.
  Bloco sem comando só passa com `# sem-verificacao: <motivo>`.
- O `scripts/verificar-padroes.mjs` sem `src/` aplica as regras de código (LGPD em log, `any`) ao repositório todo; a
  varredura de segredos (chave privada, tokens, JWT, URL de banco com senha, `.env` versionado) vale para qualquer
  arquivo alterado, em qualquer stack. Exemplo falso documentado: `osceia-allow-segredo` na linha.
