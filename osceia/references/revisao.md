# Code review obrigatório

Etapa 6 do fluxo (`.agents/harness.config`, seção 3), em todo modo: nenhuma branch sai da máquina sem code review
registrado para o conteúdo que está sendo enviado.

## Etapas

| Etapa | O que olha | Observação |
|---|---|---|
| `/code-review high` | bugs e regras do `CLAUDE.md`/`AGENTS.md` | `max` e `ultra` só com pedido da pessoa (custo) |
| `/review:review main` | padrões do repositório, checklists da stack e aderência à spec/issue | skill `review` deste marketplace |
| `/security-review` | brechas, dados pessoais (LGPD), vazamento | inclui segredos, `.env`, logs, RLS |

A skill `review` usa os checklists de [awesome-skills/code-review-skill](https://github.com/awesome-skills/code-review-skill)
(MIT, copiados em `review/references/`): `angular.md`, `react.md` e `typescript.md`. Em conflito, valem as regras OSCEIA.

## Achados

- **Modo vibecoder:** o agente corrige bug, violação de padrão e de segurança e revisa de novo (no máximo 2 rodadas).
  O que sobrar vai para a pessoa decidir.
- **Fora do vibecoder:** o agente mostra a lista e corrige só o que a pessoa aprovar.
- Achado adiado com aceite da pessoa vira issue nova: `- [x] <achado> → issue #N` em "Pendências".
  Achado ainda aberto (`- [ ] ...`) bloqueia o push.

## Registro: `review.md`

Com o código que vai no PR no stage (`git add`), `node scripts/revisao.mjs registrar` cria (ou atualiza)
`.specs/features/<issue>-<slug>/review.md`. Ele recusa se há código alterado fora do stage (a revisão veria uma versão
que o commit não leva) e avisa dos arquivos novos fora do stage, que ficam de fora:

```markdown
# Code review · #42

Assinatura: `<sha256 do conteúdo revisado>`
Data: 2026-12-22

## Etapas

- [x] `/code-review` (nível high: bugs e regras do CLAUDE.md/AGENTS.md)
- [x] `/review:review` (padrões do repositório e aderência à spec)
- [x] `/security-review` (brechas de segurança, dados pessoais e vazamento)

## Achados

| Etapa | Achado | Severidade | Decisão |
|---|---|---|---|

## Pendências

Nenhuma.

## Arquivos revisados

- `src/app/tela.ts` 1a2b3c4d5e6f
```

### Assinatura

- Hash SHA-256 das linhas `caminho<TAB>blob` dos arquivos **no stage** alterados em relação à `main` (merge-base com
  `origin/main`), **sem** `.specs/` e `.notebook/`. Blob é o id do git no index (já com os filtros do repositório: CRLF
  no Windows não muda a assinatura); arquivo apagado é `-`. No push, a mesma conta é feita sobre o commit enviado.
- Pelo stage, e não pelo working tree: rascunho solto ou arquivo que não vai no PR não quebra a assinatura.
- Por conteúdo, não por sha de commit: fora do modo vibecoder quem commita é a pessoa, depois da revisão. Commitar só o
  `review.md` (ou a spec) depois de revisar não invalida.
- Mudou o código depois da revisão: `registrar` grava a assinatura nova e **desmarca** as etapas; revisar de novo.
- `node scripts/revisao.mjs status`: o stage ainda é o que foi revisado, e não há código alterado fora dele?

## O que o `pre-push` confere

`scripts/revisao.mjs conferir <sha> <ref>`, antes da verificação (falha rápido):

1. Branch dispensada (`chore/atualizar-harness*`, `release-please--*`) ou ref que não é branch (tag): passa.
2. Branch fora de `<tipo>/<issue>-<slug>`: recusa.
3. Sem `.specs/features/<issue>-<slug>/review.md` **no commit enviado**: recusa.
4. Assinatura diferente da do commit enviado: recusa, listando os arquivos que mudaram.
5. Etapa sem marcar ou pendência aberta: recusa.
6. Tudo certo: o resumo ("Code review") vai para o carimbo `refs/verificacoes/<sha>`, junto com a verificação.

O checklist do PR tem o item do code review; o `ci.yml` reprova PR com item sem marcar.
