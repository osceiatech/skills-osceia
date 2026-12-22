## O que foi feito

<!-- Descreva de forma clara e concisa o que foi implementado. -->

### Commits

<!-- Liste os commits (Red → Green → Refactor, quando houver testes). -->

1. `test(#N)`: ...
2. `feat(#N)`: ...

## Verificação

<!-- Resultado local dos comandos da seção 2 do .agents/harness.config (o CI do GitHub não roda testes). -->

O carimbo é criado pelo hook no `git push` e conferido pelo CI; commit novo exige novo push. Não precisa colar nada.

## Checklist

- [ ] Verificação da seção 2 do `.agents/harness.config` passando (ou "sem-verificacao" justificada lá)
- [ ] Code review: `/code-review`, `/review:review` e `/security-review` registrados em `.specs/features/<issue>-<slug>/review.md`, sem pendência aberta (o `pre-push` confere)
- [ ] Depende de deploy, migration, RLS ou secret: publicado antes pela pessoa responsável (ou N/A)
- [ ] Nenhum dado pessoal real (candidato, pessoa, telefone, CPF), token, chave ou `.env` em código, teste, seed, log ou captura de tela
- [ ] Spec em `.specs/features/<issue>-<slug>/` e pesquisa em `.notebook/` (com linha no `INDEX.md`)
- [ ] Branch segue o padrão `<tipo>/<numero-da-issue>-<slug>`

Closes #<!-- número da issue -->
