# Workspace OSCEIA

Esta pasta reúne vários repositórios da OSCEIA para trabalhar em mais de um ao mesmo tempo. Ela **não** é um
repositório git: cada pasta filha com `.git` é um repositório, com o seu próprio harness (`.agents/harness.config`).

## Início de sessão

Invoque a skill `osceia` antes de qualquer ação. Ela confere o workspace (`hooks/workspace.mjs`), resume o estado de
cada repositório e pergunta sobre o modo vibecoder.

## Regras

- Regras do workspace e lista de repositórios: `.agents/workspace.config`. Em cada repositório valem o
  `.agents/harness.config` e o `AGENTS.md` dele. Em conflito, vale a regra mais restritiva.
- Código só dentro de um repositório, seguindo o fluxo dele (pesquisa → issue → branch → spec → implementação →
  code review → entrega). O guard do workspace (`.agents/guard-workspace.mjs`) repassa cada edição ao guard do
  repositório dono do arquivo; na raiz só se escreve em `.notebook/` e no `.agents/workspace.config`.
- NUNCA coloque Claude/IA como coautor: sem `Co-Authored-By:` nem "Generated with Claude Code" em commits, PRs ou issues.
- NUNCA execute `git commit`, `git push`, `git pull`, crie PR, faça deploy ou migration sem pedido explícito para
  aquela ação, nesta conversa (exceto no modo vibecoder, nos limites do `harness.config` de cada repositório).
