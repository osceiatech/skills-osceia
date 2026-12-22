## 2. Testes: antes e depois de cada incremento

Cada incremento (uma task, um arquivo, uma refatoração) segue:

1. ANTES de mudar qualquer coisa: rodar a verificação completa e registrar o resultado.
   Se algo já falha, avisar a pessoa antes de começar: a falha não é do agente, mas precisa ficar registrada.
2. Fazer a mudança.
3. DEPOIS: rodar a verificação completa de novo. Só seguir para o próximo incremento com tudo passando.

Verificação completa: os comandos do bloco abaixo, todos e nesta ordem. Este repositório não é Angular nem React, então
os comandos são do próprio repositório (ex.: `deno task test`, `deno lint`, `deno check supabase/functions/**/*.ts`),
mesmo que ele tenha `package.json`: nesse caso, liste aqui também os scripts npm que valem (ex.: `npm test`).
O `.githooks/pre-push` roda cada linha não comentada deste bloco (`scripts/verificacao.mjs`) no shell do sistema
(`cmd` no Windows, `sh` no Linux): use comandos que funcionem nos dois. Bloco sem comando só passa com a linha
`# sem-verificacao: <motivo>` (ex.: repositório só de HTML estático); sem ela, o push é recusado.

```bash
# Liste aqui os comandos de verificação do repositório, um por linha.
```

- Padrões OSCEIA (`node scripts/verificar-padroes.mjs`) também fazem parte da verificação: rodam no `pre-push` sobre os
  arquivos alterados da branch (`any`, dado pessoal em log e segredos: chave, token, JWT, `.env` versionado).
  Erro bloqueia o push; aviso só informa.
- Proibido pular, desativar ou apagar teste para fazer a verificação passar.
- Proibido dizer que passou sem ter rodado. O relatório final mostra o resultado de cada comando.
- Sem `package.json` não há `npm install` para ligar os hooks: em cada clone, rodar uma vez `node scripts/instalar-hooks.mjs`.

### A verificação roda na máquina, não no GitHub

- O CI do GitHub NÃO roda testes nem build. O `pre-push` roda a verificação, os padrões e confere o code review
  (seção 3, passo 6) e grava o carimbo `refs/verificacoes/<sha>` com o resumo; o `ci.yml` só confere o carimbo,
  o checklist do PR e a issue vinculada.
- Contornar com `--no-verify` é proibido. PR com check vermelho NÃO é mergeado.
