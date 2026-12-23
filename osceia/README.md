# osceia

Padrões Angular/React da OSCEIA, harness de governança (hooks git, guard, CI), ciclo de verificação e fluxo do levantamento ao deploy. Chamada com `/osceia`.

## Instalar

```bash
/plugin marketplace add osceiatech/skills-osceia
/plugin install osceia --marketplace osceiatech/skills-osceia
```

Ou, sem menu: `claude plugin install osceia@skills-osceia --scope user`.

O plugin já registra o hook `SessionStart`, que em projeto Angular, React ou genérico (outra stack, com harness) manda invocar a skill e rodar o ciclo de verificação, e num **workspace** (pasta com vários repositórios OSCEIA, ex.: `~/Documents/osceia`) cria a estrutura que exige as regras em cada repositório ([`references/workspace.md`](./references/workspace.md)). Toda branch passa por **code review obrigatório** (`/code-review`, `/review:review`, `/security-review`), conferido no `pre-push` ([`references/revisao.md`](./references/revisao.md)). No modo vibecoder, o agente principal orquestra subagentes. Detalhes em [`references/governance-hooks.md`](./references/governance-hooks.md).
