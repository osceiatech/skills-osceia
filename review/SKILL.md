---
name: review
description: Review the changes since a fixed point (commit, branch, tag, or merge-base) along two axes — Standards (does the code follow this repo's documented coding standards and the stack checklists for Angular, React and TypeScript?) and Spec (does the code match what the originating GitHub issue and the spec in .specs/ asked for?). Runs both reviews in parallel sub-agents and reports them side by side. Use when the user wants to review a branch, a PR, work-in-progress changes, or asks to "review since X". It is step 6 (code review) of the OSCEIA flow, with /code-review and /security-review.
---

# Review

Revisão em dois eixos do diff entre `HEAD` e um ponto fixo:

- **Standards**: o código segue os padrões documentados do repositório e os checklists da stack (Angular, React, TypeScript)?
- **Spec**: o código implementa fielmente a issue e a spec de origem?

Os dois eixos rodam como **subagentes em paralelo**, para um não contaminar o contexto do outro, e esta skill junta os achados.

Nos projetos OSCEIA esta é uma das três etapas obrigatórias do code review (`.agents/harness.config`, seção 3, passo 6),
junto com `/code-review` e `/security-review`. O resultado vai para `.specs/features/<issue>-<slug>/review.md`
(`node scripts/revisao.mjs registrar`).

## Processo

### 1. Fixar o ponto de comparação

Use o que a pessoa disser: SHA, branch, tag, `main`, `HEAD~5` etc. Sem nada dito: num repositório com
`.agents/harness.config` (OSCEIA), o ponto é a `main` (`origin/main`, se existir), porque toda branch sai dela. Fora disso,
pergunte: "Revisar contra o quê: uma branch, um commit ou a `main`?", e não siga sem a resposta.

Guarde o comando do diff uma vez: `git diff <ponto>...HEAD` (três pontos: compara com o merge-base). Inclua também o que
ainda não foi commitado (`git diff HEAD` e `git status --short`): fora do modo vibecoder, a revisão acontece antes do
commit. Liste os commits com `git log <ponto>..HEAD --oneline`.

### 2. Achar a spec

Nesta ordem:

1. **Spec da branch:** a branch segue `<tipo>/<issue>-<slug>`; a spec fica em `.specs/features/<issue>-<slug>/`
   (`spec.md`, `design.md`, `tasks.md`).
2. **Issue do GitHub:** o número da branch ou as referências nos commits (`#123`, `Closes #45`, `Refs #45`). Ler com
   `gh issue view <n>`: o corpo tem `Contexto`, `DOR` e `DOD`, e o DOD são os critérios de aceite.
3. Um caminho que a pessoa passou como argumento.
4. Um PRD/spec em `docs/`, `specs/` ou `.scratch/` com o nome da branch ou da feature.
5. Nada disso: pergunte onde está a spec. Se não houver, o subagente **Spec** não roda e o relatório diz "sem spec".

Sem `gh` ou sem login: use só a spec em `.specs/` e avise que a issue não foi lida.

### 3. Achar as fontes de padrão

Tudo o que documenta como o código deve ser escrito:

- `AGENTS.md`, `CLAUDE.md`, `.claude/CLAUDE.md`, `.agents/harness.config` (OSCEIA: fluxo, dados pessoais, segredos)
- `CONTRIBUTING.md`, `CONTEXT.md`, `docs/adr/` (decisões de arquitetura são padrão)
- `.editorconfig`, `eslint.config.*`, `biome.json`, `prettier.config.*`, `tsconfig.json` (padrões que ferramentas já
  checam: citar, mas não rechecar)
- `STYLE.md`, `STANDARDS.md`, `STYLEGUIDE.md` ou parecidos, na raiz ou em `docs/`

**Checklists da stack** (em `${CLAUDE_SKILL_DIR}/references/`, de awesome-skills/code-review-skill, MIT), conforme o diff:

| Diff toca em | Checklist |
|---|---|
| projeto com `angular.json` | `references/angular.md` |
| projeto com `react` no `package.json` | `references/react.md` |
| qualquer `.ts`/`.tsx` (inclusive Deno) | `references/typescript.md` |

Partes do `angular.md` estão em chinês: leia normalmente e relate em português. Em conflito com as regras do repositório
(ex.: o `AGENTS.md` da OSCEIA manda não declarar `OnPush` no Angular 22+ e proíbe `ngClass`), **vale o repositório**: o
checklist completa as regras, não as substitui.

### 4. Disparar os dois subagentes em paralelo

Uma única mensagem com duas chamadas `Agent`, as duas com o subagente `general-purpose`.

**Prompt do subagente Standards**, com:

- o comando do diff, a lista de commits e se há mudança não commitada;
- os arquivos de padrão do passo 3 e os caminhos absolutos dos checklists da stack que se aplicam;
- a instrução: "Leia os padrões e os checklists. Depois leia o diff. Relate, por arquivo/trecho, cada ponto em que o
  diff viola um padrão documentado ou um item do checklist. Cite a fonte (arquivo + regra). Separe violação clara de
  questão de julgamento. Pule o que ferramenta já checa. Em conflito entre checklist e regra do repositório, vale o
  repositório. Até 400 palavras, em português."

**Prompt do subagente Spec**, com:

- o comando do diff e a lista de commits;
- o caminho da spec e o corpo da issue (Contexto, DOR, DOD);
- a instrução: "Leia a spec e a issue. Depois leia o diff. Relate: (a) requisitos ou itens do DOD pedidos e ausentes ou
  parciais; (b) comportamento do diff que não foi pedido (fora do escopo); (c) requisitos que parecem implementados mas
  com implementação que parece errada. Cite a linha da spec ou da issue em cada achado. Até 400 palavras, em português."

Sem spec, pule o subagente Spec e diga isso no relatório.

### 5. Juntar

Mostre os dois relatórios sob `## Standards` e `## Spec`, na íntegra ou com limpeza leve. **Não** misture nem
reordene os achados: os eixos são separados de propósito, para a pessoa ver cada um.

Termine com uma linha: total de achados por eixo e o pior achado, se houver.

Num projeto OSCEIA, leve os achados para a tabela "Achados" do `review.md` (etapa `/review:review`) com a decisão de
cada um. Só marque a etapa depois de rodar esta revisão sobre o conteúdo registrado.

## Por que dois eixos

Uma mudança pode passar em um eixo e falhar no outro:

- Código que segue todos os padrões, mas implementa a coisa errada: **Standards ok, Spec falha.**
- Código que faz exatamente o que a issue pediu, mas quebra as convenções do projeto: **Spec ok, Standards falha.**

Relatar separado impede que um eixo esconda o outro.
