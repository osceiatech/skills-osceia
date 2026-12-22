# OSCEIA {{PROJETO}}

Repositório da OSCEIA fora da stack Angular/React. Escreva código funcional, sustentável, seguro e testado,
seguindo as convenções que o próprio repositório já usa (leia o README e os arquivos vizinhos antes de mudar).

## Início de sessão

Invoque a skill `osceia` antes de qualquer ação e resuma o contexto (projeto, branch, passo do fluxo).

## Regras do agente (harness)

- Fluxo de task, Git/GitHub, issues, PRs, code review, `.notebook/` e deploy: leia `.agents/harness.config`.
  Em conflito, vale a regra mais restritiva.
- Mensagens de commit: `.github/git-commit-instructions.md`.
- NUNCA coloque Claude/IA como coautor: sem `Co-Authored-By:` nem "Generated with Claude Code" em commits, PRs ou issues.
- NUNCA execute `git commit`, `git push`, `git pull`, crie PR, faça deploy ou migration sem pedido
  explícito para aquela ação, nesta conversa (exceto no modo vibecoder, nos limites do `harness.config`).
  IA edita arquivos e reporta o que mudou.
- Verificação (testes, lint, build) do repositório: comandos da seção 2 do `.agents/harness.config`.

## Código

- TypeScript (inclusive Deno): `strict`, sem `any` (use `unknown`).
- Segredos (chaves, tokens, service role, senhas de banco) só em secrets ou variáveis de ambiente: nunca no código,
  em `.env` versionado, no `.notebook/`, em issue ou em PR.
- Dados pessoais (LGPD): nunca em log, teste, seed ou exemplo; use dados fictícios.
