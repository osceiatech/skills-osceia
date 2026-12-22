---
name: osceia
description: >
  Padrões e diretrizes para desenvolvimento Angular na OSCEA (Secretaria) e para a
  governança de projetos, do levantamento de requisitos ao deploy.
  Use esta skill SEMPRE que o usuário pedir para criar, editar ou revisar qualquer
  componente, serviço, diretiva, rota, guard, interceptor ou qualquer arquivo Angular
  dentro do contexto de um projeto da OSCEA / Secretaria.
  Também use ao configurar autenticação (Firebase para projetos públicos, Azure AD/MSAL
  para projetos de uso interno), integração com Supabase self-hosted (banco auxiliar),
  integração com o Twenty CRM via Edge Functions, Edge Functions e a convenção de prefixo
  por projeto do repositório osceia-api, estilização com Tailwind 4 (PrimeNG foi abandonado), estrutura
  de pastas, lazy loading, signals, zoneless change detection, acessibilidade (AXE / WCAG AA)
  ou o fluxo de governança do projeto (pesquisa/BPMN → grill-me → tlc-spec-driven →
  gh-issue-dor-dod/gh-issue → implementação → code review obrigatório), o modo vibecoder (agente
  principal orquestra subagentes), o code review (/code-review, /review:review, /security-review)
  e o modo workspace (pasta que reúne vários repositórios OSCEIA, inclusive de outras stacks).
  Frases que disparam esta skill: "cria um componente", "novo serviço", "estrutura de pastas",
  "feature de", "rota lazy", "autenticação", "guard", "interceptor", "signal", "OnPush",
  "zoneless", "tailwind", "acessibilidade", "axe", "wcag", "supabase",
  "banco auxiliar", "edge function", "twenty crm", "msal", "firebase", "azure ad",
  "governança", "spec", "issue", "dor", "dod", "harness", "branch", "pr", "code review",
  "revisão", "vibecoder", "workspace", "vários repositórios".
  TAMBÉM deve ser invocada NO INÍCIO DE TODA SESSÃO em qualquer projeto OSCEA (Angular, React
  ou repositório com `.agents/harness.config`) e num workspace OSCEIA (pasta com vários
  repositórios, ex.: `~/Documents/osceia`), antes de qualquer outra ação — ver seção 0.
---

# Angular OSCEA — Padrões e Diretrizes

Este documento define **como escrever código Angular** e **como conduzir um projeto**
nos projetos da OSCEA (Secretaria). Toda geração de código e todo fluxo de trabalho
deve seguir estas regras sem exceção.

Para templates, exemplos e detalhes, consulte os arquivos em `references/`:
- `references/component-templates.md` — Componente, serviço, guard, interceptor, form
- `references/auth-firebase.md` — Autenticação Firebase (projetos públicos)
- `references/auth-azure-ad.md` — Autenticação Azure AD / MSAL (projetos internos)
- `references/supabase.md` — Integração Supabase: SupabaseService, stores, Edge Functions
- `references/twenty-crm.md` — Integração com o Twenty CRM e convenção de prefixos do osceia-api
- `references/structure.md` — Estrutura de pastas, nomenclatura, checklist de PR
- `references/deploy.md` — Deploy sem provedor fixo: regras de segurança e eficiência e modelos (Firebase Hosting, Azure SWA)
- `references/governance-hooks.md` — Hooks do Claude Code para as regras de governança (`hooks/`)
- `references/primeng-migration.md` — Plano de saída do PrimeNG: estado por projeto e equivalentes
- `references/versionamento.md` — SemVer, release-please, `npm run release:pr` e a versão na tela
- `references/revisao.md` — Code review obrigatório: etapas, `review.md`, assinatura e o que o `pre-push` confere
- `references/workspace.md` — Modo workspace (vários repositórios numa pasta) e harness genérico (outras stacks)
- `templates/harness/` — Arquivos do harness (`.agents/`, `.githooks/`, `.github/`, `scripts/`, `.claude/`, `AGENTS.md`) copiados pelo bootstrap
- `templates/generico/` e `templates/secao-2-generico.md` — O que muda no harness de repositório que não é Angular nem React
- `templates/workspace/` — Raiz do workspace (`.agents/workspace.config`, guard, `.claude/`, `AGENTS.md`)

---

## 0. Início de Sessão (obrigatório)

Esta skill é chamada **no início de toda sessão** em projeto OSCEA ou num workspace OSCEIA (o hook
`hooks/session-start.mjs` lembra disso; sem ele, invoque manualmente). Antes de qualquer
outra ação:

1. **Detectar o projeto:** `angular.json` na raiz (Angular), `react` em `dependencies`/`devDependencies` do
   `package.json` (React) ou `.agents/harness.config` / repositório dentro de um workspace (**genérico**: outra stack,
   ex.: Deno/Supabase; regras Angular não valem e os comandos de verificação vêm da seção 2 do `harness.config`).
   **Workspace:** a pasta não é repositório git e reúne repositórios OSCEIA (`.agents/workspace.config`, ou algum filho
   com remoto `osceiatech/` ou com harness). Nesse caso, seguir a **seção 0.1** no lugar dos passos 3 a 5 e voltar
   aqui para os passos 2, 6, 7 e 8. Se não for nada disso, ignorar esta seção.
2. **Exigir o RTK em dia:** `node "${CLAUDE_SKILL_DIR}/hooks/rtk.mjs"` confere se o
   [RTK](https://github.com/rtk-ai/rtk) está instalado, **na última release** publicada no GitHub
   e ligado ao Claude Code (`rtk hook claude` no `~/.claude/settings.json`). Se faltar algo (o
   hook avisa "RTK OBRIGATÓRIO"), mostrar o problema e pedir autorização para rodar
   `node "${CLAUDE_SKILL_DIR}/hooks/rtk.mjs" --instalar`: instala ou atualiza a última release com o
   SHA-256 conferido — no Linux/macOS pelo `install.sh` oficial; no Windows em Node (o `install.sh`
   exige `unzip`, que o Git for Windows não traz), em `~/bin`, que o Git Bash tem no `PATH` — e roda
   `rtk init -g --auto-patch` sem telemetria. Depois, avisar que o Claude Code precisa ser reiniciado.
   **Sem RTK em dia, não seguir com a tarefa**: se a pessoa recusar,
   explicar que o RTK é obrigatório nos projetos OSCEA e parar. Offline (última release desconhecida),
   vale a versão instalada, desde que esteja ligada ao Claude Code.
3. **Rodar o ciclo de verificação:** `node "${CLAUDE_SKILL_DIR}/hooks/verificar-ciclo.mjs"`
   (`--rapido` pula os testes). Ele roda, nesta ordem e sem alterar nada: (a) harness e
   templates presentes (`bootstrap-harness.mjs --check`) e em dia (`sync-harness.mjs`);
   (b) `npm test`; (c) padrões da skill (`scripts/verificar-padroes.mjs --all`; as regras
   Angular só valem em Angular, `any` e LGPD valem também em React). Reportar ao usuário cada
   etapa que falhou. Para corrigir o harness: `node "${CLAUDE_SKILL_DIR}/hooks/bootstrap-harness.mjs" --check`.
   Se faltar algo, rodar sem `--check`: ele cria só o que não existe (nunca sobrescreve),
   a partir de `templates/harness/`, adiciona `prepare`/`carimbo`/`release:pr` ao `package.json`, liga
   o `core.hooksPath` e lista as pendências manuais (deploy detectado ou a descrever na seção 6,
   repositório e comandos no `harness.config`). O harness não exige provedor de deploy: Azure,
   Firebase, script manual ou nenhum ficam na seção 6 do projeto (`references/deploy.md`). Cumprir as pendências ou avisar o usuário.
   **Atualizar o harness:** se o projeto já tem harness mas ele está atrás da versão desta skill
   (o hook avisa "HARNESS DESATUALIZADO"; ou `node "${CLAUDE_SKILL_DIR}/hooks/atualizar-harness.mjs"`
   devolve exit 1), mostrar ao usuário o que mudaria e **perguntar** se atualiza agora. Só com "sim":
   `node "${CLAUDE_SKILL_DIR}/hooks/atualizar-harness.mjs" --apply`. Ele exige working tree limpo,
   cria a branch `chore/atualizar-harness-<versão>` a partir da `main` (via expressa: o guard libera
   só arquivos do harness, sem issue/spec), cria o que falta, sobrescreve os arquivos de enforcement
   e atualiza o `.agents/harness.config` **por seção** — cabeçalho e seções 1, 3, 4 e 5 vêm da skill;
   seções 2, 6 e 7+ (do projeto) são preservadas e, se diferirem do modelo, só são apontadas para
   revisão. Não commita: commit, push e PR seguem a seção 1 do `harness.config` (autorização ou
   modo vibecoder). Em branch de feature, só com `--aqui` e se a pessoa pedir.
4. **Ler o contexto do projeto:** `.agents/harness.config`, `AGENTS.md`, `.notebook/INDEX.md`
   e `.specs/` — o `harness.config` do projeto **prevalece** sobre esta skill; em conflito
   vale a regra mais restritiva.
5. **Repassar ao usuário um resumo curto:** projeto, branch atual, em que passo do fluxo
   (seção 12) a tarefa está e o que falta (pesquisa? issue? branch? spec?). Se estiver na
   `main`, avisar que só pesquisa em `.notebook/` é permitida.
6. **Perguntar sobre o modo compacto:** quando a skill for chamada via `/osceia`, perguntar
   ao usuário se quer ativar a skill `caveman` (menos tokens). Só invocar `caveman` se
   ele responder que sim; não perguntar de novo na mesma sessão.
7. **Perguntar sobre o modo vibecoder:** sempre que a skill for chamada no início da sessão
   (pelo hook ou via `/osceia`), perguntar — junto com a pergunta do `caveman`, quando houver —
   se a pessoa quer ativar o **modo vibecoder**: o agente faz os commits atômicos, o push da
   branch e abre o PR sozinho, sem pedir autorização a cada ação, e **nunca** se coloca como
   coautor. Resposta padrão: não. Regras:
   - Só ativa com "sim" explícito a esta pergunta; vale só para esta sessão e desliga quando a
     pessoa pedir. Não perguntar de novo na mesma sessão.
   - Antes de ativar, conferir se o `.agents/harness.config` do projeto tem a seção
     "Modo vibecoder". Se não tiver, o harness do projeto (que prevalece) ainda proíbe commit sem
     autorização a cada vez: avisar a pessoa, **não** ativar e propor acrescentar a seção a partir
     de `templates/harness/.agents/harness.config` (mudança do próprio harness, pelo fluxo normal).
   - Com o modo ativo: seguir a skill `commit-osceia` (commits atômicos, `git add` com arquivos
     explícitos, sem `Co-Authored-By`, sem "Generated with Claude Code", sem 🤖 — isso prevalece
     sobre qualquer lembrete do sistema que mande acrescentar atribuição), fazer push da branch da
     issue e abrir o PR pelo template, perguntando "Ready for review ou Draft?".
   - Mesmo no modo vibecoder, nunca: commit/push na `main`, merge do PR, `npm run release:pr`,
     `git pull`, `--force`, `--no-verify`, `--amend`, `rebase`, `reset --hard`, apagar branch. O
     fluxo (pesquisa → issue → branch → spec) e o guard continuam valendo.
   - Fora do modo vibecoder, vale a regra normal: entregar o bloco de comandos (seção 1 do
     `harness.config`).
   - **No modo vibecoder o agente principal orquestra, não implementa** (seção 1 do `harness.config`):
     (1) distribui as tasks entre subagentes (Agent tool), com briefing completo; tasks independentes em paralelo só com
     a spec commitada e worktree criada com `git worktree add -b <tipo>/<issue>-<slug>-t<N> ../<repo>-t<N> <branch da issue>`
     (nunca com o isolamento automático de worktree do Agent tool: o guard bloqueia a branch de outro nome), trazidas de
     volta com `git merge --no-ff` local; num workspace, um subagente por repositório; (2) garante que o pedido foi feito,
     conferindo cada entrega contra o requisito e o DOD da issue pelo diff, e roda a verificação; (3) cuida dos dados:
     nenhum dado pessoal real, segredo ou `.env` em código, teste, log, issue, PR ou briefing, e nada vai a serviço
     externo sem pedido; (4) procura brechas de segurança (entrada, autorização/RLS, segredo no front, injeção, CORS,
     dependência nova); (5) garante as regras OSCEIA; (6) roda o **code review** no final (seção 15) e só então faz push
     e abre o PR. Sem subagentes disponíveis, implementa ele mesmo, mantendo (2) a (6).
8. Só então atender ao pedido.

### 0.1 Workspace (vários repositórios)

Pasta que reúne repositórios OSCEIA (ex.: `~/Documents/osceia`), para trabalhar em mais de um ao mesmo tempo.
Detalhes em `references/workspace.md`.

1. **Conferir:** `node "${CLAUDE_SKILL_DIR}/hooks/workspace.mjs"` mostra a raiz (`.agents/workspace.config`,
   `.agents/guard-workspace.mjs`, `.claude/`, `AGENTS.md`) e, por repositório, a stack (angular, react ou genérico),
   a branch e o estado do harness. Pastas sem `.git` são ignoradas, com aviso. A raiz **não** vira repositório git.
2. **Aplicar, se houver pendência:** mostrar o relatório e **perguntar uma vez** se aplica. Só com "sim":
   `node "${CLAUDE_SKILL_DIR}/hooks/workspace.mjs" --apply`. Ele escreve a raiz (o guard e o `.claude/` são da skill e
   são sobrescritos; `AGENTS.md` e `workspace.config` só são criados, e a tabela de repositórios é refeita) e cria em cada
   repositório **só o que falta** do harness (completo em Angular/React, genérico nos demais), sem sobrescrever nada e
   sem trocar de branch. Harness desatualizado é só apontado: atualizar pela via expressa, repositório a repositório,
   com o "sim" da pessoa (passo 3 da seção 0). Os arquivos criados ficam sem commit: em cada repositório, commitar
   numa branch `chore/atualizar-harness` (via expressa).
3. **Repositório genérico sem comandos:** a seção 2 do `harness.config` dele precisa listar os comandos de verificação
   (ou `# sem-verificacao: <motivo>`); sem isso o `pre-push` recusa. Perguntar à pessoa quais são, se não estiverem
   claros no README.
4. **Resumir:** repositórios, branch e estado de cada um, e o próximo passo do fluxo. Uma task que muda mais de um
   repositório tem issue, branch, spec, code review e PR **em cada um** (`workspace.config`, seção 3). Comandos de Git
   e de verificação rodam dentro do repositório (`git -C <repo>`).
5. O guard do workspace (`.claude/settings.json` da raiz) repassa cada edição ao `scripts/guard-implementacao.mjs` do
   repositório dono do arquivo; na raiz só se escreve em `.notebook/` e no `.agents/workspace.config`.
---

## 1. Stack e Versões

| Tecnologia | Uso | Observação |
|---|---|---|
| **Angular v21/v22** | Framework principal | Standalone é padrão; `standalone: true` NÃO deve ser declarado. Em v22+, `OnPush` é o padrão (ver seção 2) |
| **TypeScript** | Linguagem | `strict: true` obrigatório |
| **Firebase Auth** ou **Azure AD (MSAL)** | Autenticação | Escolha é **por projeto**, nunca as duas no mesmo app — ver seção 5 |
| **Supabase (self-hosted)** | Banco auxiliar | Dados que não vão para o Twenty CRM |
| **Twenty CRM** | CRM principal | Contatos, negócios e pipeline — acessado via Edge Function proxy GraphQL |
| **Tailwind CSS 4** | Estilização primária | Sempre presente |
| ~~PrimeNG~~ | — | **Abandonado** (deixou de ser gratuito). Não adicionar em projeto novo; ver seção 6 |
| **Vitest** | Testes unitários | Não usar Karma/Jasmine |
| **Zoneless** | Change detection | `provideZonelessChangeDetection()` |

---

## 2. Regras Absolutas (nunca violar)

### TypeScript
- `strict: true` no `tsconfig.json`; proibido usar `any`; use `unknown`
- Prefira inferência de tipo quando óbvia

### Componentes Angular
- **NUNCA** declarar `standalone: true` — é o padrão no Angular v20+
- **NUNCA** usar `@HostBinding` / `@HostListener` — use `host: {}` no decorator
- **NUNCA** usar `ngClass` / `ngStyle` — use bindings `[class]` / `[style]`
- **NUNCA** usar `*ngIf`, `*ngFor`, `*ngSwitch` — use `@if`, `@for`, `@switch`
- **OnPush:** em Angular **v21 ou anterior**, declarar `changeDetection: ChangeDetectionStrategy.OnPush`;
  em **v22+** é o padrão e **NÃO** deve ser declarado (confira a versão no `package.json`)
- **SEMPRE** usar `input()` e `output()` (funções), nunca `@Input()` / `@Output()`
- **SEMPRE** usar `inject()` para injeção de dependências, nunca constructor injection
- Caminhos de template e estilos externos: **sempre relativos** ao arquivo `.ts`

### Estado
- `signal()` para estado local; `computed()` para derivado; `effect()` para side effects
- **NUNCA** usar `.mutate()` em signals — use `.update()` ou `.set()`

### Formulários
- Prefira **Reactive Forms** com tipagem explícita: `FormControl<string>`, `FormGroup<{...}>`

### Imagens
- Use `NgOptimizedImage` para imagens estáticas; não funciona com base64 inline

---

## 3. Arquitetura de Dados: Twenty CRM + Supabase como Banco Auxiliar

A OSCEA usa **duas fontes de dados** com responsabilidades bem separadas:

```
Twenty CRM          → contatos, negócios, pipeline comercial, relacionamentos
Supabase (auxiliar) → dados operacionais, documentos, registros internos, uploads
```

- Componentes **nunca** acessam Twenty CRM ou Supabase diretamente — sempre via um
  serviço de dados específico.
- Twenty CRM é acessado **exclusivamente via GraphQL, através de uma Edge Function
  proxy** (nunca direto do browser — a API do Twenty não deve ser exposta no cliente).
  Ver `references/twenty-crm.md` para o padrão completo (`TwentyService.graphql<T>()`,
  queries em `core/graphql/[entidade].queries.ts`).
- Supabase self-hosted é o **banco auxiliar**: um único singleton `SupabaseService`
  em `core/supabase.service.ts`; toda operação passa por um serviço de dados por entidade.
- Tipos das entidades: definidos manualmente em `core/types/` ou `models/` da feature.

### Schema customizado

- Usar schema separado (ex: `oscea`, `camara`, `marketing`) em vez de `public`
- Configurar no cliente: `createClient(url, key, { db: { schema: 'meu-schema' } })`
- Em self-hosted, adicionar ao `PGRST_DB_SCHEMAS` no `docker-compose.yml` do servidor

> Ver `references/supabase.md` para implementação completa de SupabaseService,
> stores com signals e Edge Functions. Ver `references/twenty-crm.md` para a
> integração com o Twenty CRM.

---

## 4. Estrutura de Pastas

```text
src/
├── app/
│   ├── core/
│   │   ├── auth/                 # Firebase OU Azure AD — guards, serviço, interceptor
│   │   ├── supabase.service.ts   # Singleton do cliente Supabase
│   │   ├── graphql/              # Queries/mutations do Twenty CRM (raw GraphQL strings)
│   │   ├── services/             # API services globais (edge-functions.service.ts, twenty.service.ts)
│   │   └── utils/                # Helpers globais (supabase-error.ts, etc.)
│   │
│   ├── layout/                   # Shell (header, sidebar, router-outlet)
│   │   ├── components/
│   │   ├── app.layout.component.ts
│   │   └── layout.service.ts
│   │
│   ├── shared/
│   │   ├── components/           # UI Atoms reutilizáveis
│   │   ├── directives/           # A11y, máscaras
│   │   └── models/               # Interfaces, Enums, Types globais
│   │
│   ├── features/                 # Domínios de negócio — SEMPRE lazy loaded
│   │   └── [feature]/
│   │       ├── components/       # Dumb components
│   │       ├── pages/            # Smart components (gerenciam estado)
│   │       ├── services/         # [entidade].service.ts — operações Supabase/Twenty
│   │       ├── store/            # [feature].store.ts — signals store
│   │       └── [feature].routes.ts
│   │
│   ├── app.config.ts
│   ├── app.routes.ts
│   └── app.component.ts
│
├── supabase/
│   ├── config.toml               # verify_jwt por função
│   └── functions/
│       ├── deno.json              # mapa de imports Deno
│       ├── _shared/                # cors.ts, supabase.ts, auth.ts
│       └── [prefixo]-[acao]/       # ex.: cam-create-inscricao — ver seção 11
│           └── index.ts
│
├── public/
└── styles.css
```

> Para nomenclatura de arquivos e classes ver `references/structure.md`

---

## 5. Autenticação — Firebase (público) ou Azure AD/MSAL (interno)

**A escolha do provider de auth é relativa ao tipo de projeto — nunca as duas no
mesmo app:**

| Tipo de projeto | Provider | Exemplos reais |
|---|---|---|
| **Público** — cidadãos, candidatos, uso externo | **Firebase Auth** | osceia-camara, osceia-app |
| **Interno** — uso exclusivo de colaboradores OSCEA | **Azure AD / MSAL** | osceia-marketing, osceia-admin, osceia-contratos |

Ao iniciar um novo projeto Angular, pergunte (ou confirme no `.specs/project/PROJECT.md`)
se o público-alvo é externo ou interno **antes** de configurar auth. Nunca assuma Firebase
por padrão.

- Projetos públicos: ver `references/auth-firebase.md` (`FirebaseAuthService`, `authGuard`,
  `authInterceptor` injetando `idToken`).
- Projetos internos: ver `references/auth-azure-ad.md` (`MsalService`, `MsalGuard`,
  `MsalInterceptor` injetando o token do Azure AD).
- Em ambos os casos: guard no nível do layout shell (não em cada feature), estado do
  usuário exposto como signal, e o token é injetado automaticamente via interceptor —
  services nunca lidam com o token manualmente.

---

## 6. Estilização

```css
/* styles.css */
@import "tailwindcss";

/* Design Tokens — variáveis CSS próprias do projeto, nunca hardcode nos componentes */
@theme {
  --color-primary-900: #0F3A22;
  --color-primary-500: #3FA06D;
  /* ... paleta definida por projeto */
}
```

- **Tailwind 4 é a única base de estilo.** Layout, utilitários e tokens (`@theme`) por projeto
  (não existe design system compartilhado — cada projeto define a própria paleta em `styles.css`)
- **PrimeNG foi abandonado** (versão paga). Em projetos que ainda o usam (osceia-admin,
  osceia-app, osceia-camara, osceia-marketing, osceia-institucional), **não expandir o uso**:
  novos componentes saem em Tailwind + componentes próprios em `shared/components/`, e a
  remoção é feita por feature, via issue/spec — nunca em lote dentro de outra task
- Ícones: `primeicons` (pacote gratuito, MIT) é aceito onde já existe, como no osceia-ja-pedagogico
- Componentes interativos próprios (modal, select, tabela, datepicker) devem cumprir a
  seção 7 (foco, ARIA, teclado); pode-se usar `@angular/cdk` para a11y/overlay

---

## 7. Acessibilidade (A11y)

Todo componente deve passar no AXE e seguir WCAG AA:
- Contraste mínimo 4.5:1 (texto normal) e 3:1 (texto grande)
- Foco de teclado lógico e visível
- ARIA correto em componentes customizados
- Todo `<input>` com `<label>` associado ou `aria-label`

---

## 8. Change Detection e Performance

- **Zoneless**: `provideZonelessChangeDetection()` no `app.config.ts`
- Nunca depender de `NgZone` para disparar detecção
- Todo componente em OnPush (explícito em v21, padrão em v22+ — ver seção 2)
- Reatividade via signals

---

## 9. Rotas e Lazy Loading

```typescript
export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/auth/pages/login-page.component').then(m => m.LoginPageComponent) },
  {
    path: '',
    component: AppLayoutComponent,
    canActivate: [authGuard],         // guard no shell, não em cada feature
    children: [
      { path: 'dashboard', loadChildren: () => import('./features/dashboard/dashboard.routes').then(m => m.DASHBOARD_ROUTES) },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },
];
```

---

## 10. Testes

- **Vitest** — não Karma, não Jasmine
- `*.spec.ts` no mesmo diretório do arquivo testado
- Foco: lógica de negócio nos services e stores; interações de usuário nos componentes

---

## 11. Edge Functions e Convenção de Prefixos (osceia-api)

Todas as Edge Functions da OSCEA seguem a convenção **`[prefixo-do-projeto]-[acao]`**
(kebab-case), documentada e consolidada no repositório `osceia-api`:

| Prefixo | Domínio/Projeto |
|---|---|
| `cam-` | Câmara Municipal (osceia-camara) |
| `mkt-` | Marketing Hub (osceia-marketing) |
| `oapp-` | App de Vagas (osceia-app) |
| `edu-` | Educação (consulta IES/escolas) |
| `contratos-` | OSCEA Contratos |
| *(sem prefixo)* | Projetos internos (`auth-me`, `upload`) |

- Cada projeto Angular mantém suas próprias functions em `supabase/functions/` já
  nomeadas com o prefixo correto (ex.: `cam-create-inscricao` dentro de osceia-camara).
- O repositório `osceia-api` é a fonte consolidada de deploy multi-domínio (self-hosted
  via SSH/SCP): `node scripts/deploy-functions.mjs --only <prefixo>` ou
  `--fn <nome-da-funcao>` para hotfix pontual.
- Nunca crie uma function sem prefixo de domínio, exceto utilitários genéricos já
  estabelecidos (`upload`, `auth-me`).

> Ver `references/twenty-crm.md` para o detalhe do proxy GraphQL do Twenty CRM
> (`cam-sync-twenty` e equivalentes por domínio).

---

## 12. Governança de Projeto

Todo projeto ou feature nova segue este fluxo, sem pular etapas:

1. **Pesquisa e formação** — levantamento do processo (BPMN) ou do escopo do projeto.
2. **`grill-me`** — stress-test do plano/design com o usuário até fechar entendimento.
3. **`tlc-spec-driven`** — cria as specs (`spec.md`, `design.md`, `tasks.md`, `context.md`)
   em `.specs/features/[feature]/` a partir do que foi decidido no grill.
4. **`gh-issue-dor-dod`** — cria a issue no GitHub pelo template do repositório (corpo só com
   `Contexto` / `DOR` / `DOD`), aplicando os checklists de Definition of Ready e Done.
5. **Branch** `<tipo>/<issue>-<slug>` a partir da `main` atualizada, e **spec completa**
   (`spec.md`, `design.md`, `tasks.md`) em `.specs/features/<issue>-<slug>/`.
6. **Implementação** — uma task do `tasks.md` por vez, com verificação (`npm test` +
   `npm run build`, ou os comandos da seção 2 no repositório genérico) antes e depois de cada uma.
   **Nunca na `main`.** No modo vibecoder, distribuída entre subagentes (seção 0, passo 7).
7. **Code review (obrigatório)** — `/code-review` (high), `/review:review` e `/security-review`, achados tratados e
   registro em `.specs/features/<issue>-<slug>/review.md` (`node scripts/revisao.mjs registrar`). Seção 15.
8. **Entrega** — o agente não commita/pusha/abre PR: entrega à pessoa o bloco de comandos
   pronto (commit, push, `gh pr create`, checks, merge) com o resultado real da verificação.
   O bloco termina com `npm run release:pr`, que abre ou atualiza o PR de release (versão SemVer
   e `CHANGELOG.md`); mergear esse PR é lançar a versão (`references/versionamento.md`).
   `gh pr create` não tem `--no-draft`: Ready for review é sem flag.

Toda pesquisa vai para `.notebook/AAAA-MM-DD-<slug>.md` (+ linha em `.notebook/INDEX.md`
com `#<issue>`), sem dado pessoal real, token ou credencial. Dúvidas em aberto na pesquisa
disparam o `grill-me`; pergunta sem resposta bloqueia a criação da issue.

Todos os documentos gerados (specs, ADRs, PRDs, etc.) devem estar **em português**.
Quando for necessário exportar um `.md` para PDF (ex.: para compartilhar com quem não
usa Git), usar a skill `md-to-pdf`.

Spec antes de codar, branch/issue e testes são **bloqueados** pelo harness do projeto
(seção 13), não apenas lembrados. Ao mexer em lógica condicional densa, rodar a skill
`cyclomatic-complexity`; ao planejar mudança de interface, `design-an-interface`.
Detalhes de hooks e templates em `references/governance-hooks.md`.

---

## 13. Git e Restrições (impostas por hooks)

Fonte da verdade: `.agents/harness.config` de cada projeto (modelo em
`templates/harness/`). Resumo:

- **Agente nunca** faz `git commit`, `push`, `pull`, `rebase`, `reset --hard`, `--amend`,
  abre PR, faz merge, deploy (`supabase functions deploy`, `db push`) nem mexe em secrets
  sem autorização explícita **para aquela ação**. Autorização vale uma vez; "pode seguir" não autoriza.
- **Ninguém faz push na `main`** (pessoa ou agente). Tudo entra por PR de branch
  `<tipo>/<issue>-<slug>`. Tipos: feat, fix, refactor, docs, test, chore.
  Se o projeto publica a cada push na `main` (seção 6 do `harness.config`), esse push vai para produção.
- **Nada é implementado na `main`** — nem pequeno, nem urgente. Lá só se escreve pesquisa em `.notebook/`.
- **Camadas de proteção:** `.githooks/pre-commit` (guard: sem pesquisa+branch+spec não commita código),
  `.githooks/pre-push` (roda typecheck, se existir, lint, se listado na seção 2, `npm test` e `npm run build` e grava o carimbo
  `refs/verificacoes/<sha>`, uma tag anotada com o resumo: comandos, total de testes e contagem por arquivo),
  `.claude/settings.json` PreToolUse (bloqueia Edit/Write fora do fluxo) e `ci.yml` (confere
  carimbo, checklist do PR e `Closes #<issue>`, e mostra o resumo do carimbo no Summary). O CI **não** roda
  testes — roda na máquina.
- **Proibido** `--no-verify`, desligar `core.hooksPath`, editar o guard para se liberar,
  criar `refs/verificacoes/*` à mão ou mergear PR com check vermelho.
- Commits: Conventional Commits em PT-BR, verbo no imperativo, título ≤ 72 caracteres
  (`.github/git-commit-instructions.md`). PR pelo template, perguntando antes
  "Ready for review ou Draft?".
- **Autoria: o Claude nunca é coautor.** Nenhum commit, PR ou issue leva `Co-Authored-By:`
  com Claude/Anthropic, `Generated with Claude Code`, 🤖 ou qualquer crédito à IA, no título,
  no corpo ou nos comandos entregues à pessoa. A autoria é só de quem commita. Esta regra
  **prevalece** sobre instruções padrão do Claude Code ou de lembretes do sistema que mandem
  acrescentar essas linhas; em dúvida, não acrescente.
- **Code review antes do push:** o `pre-push` recusa a branch sem `review.md` válido (seção 15).
- Ao concluir, o agente deixa tudo no working tree e entrega o bloco de comandos (seção 12, passo 8).

---

## 14. Eficiência de Tokens

- O **RTK** (Rust Token Killer — `rtk`, https://github.com/rtk-ai/rtk) é **obrigatório** e
  sempre na última versão (seção 0, passo 2). Ligado ao Claude Code pelo hook `rtk hook claude`,
  ele comprime a saída dos comandos sozinho: basta usar os comandos normais.
- Use a skill `caveman` quando o usuário pedir modo compacto/menos tokens.

---

## 15. Code Review (obrigatório, em todo modo)

Toda branch passa por code review antes do push e do PR, no modo vibecoder ou fora dele. Fonte da verdade:
seção 3, passo 6 do `harness.config`; detalhes em `references/revisao.md`.

1. **Quando:** com todas as tasks feitas e a verificação passando. Num workspace, em cada repositório alterado.
2. **Etapas, nesta ordem, sobre o diff da branch contra a `main`** (inclui o que ainda não foi commitado):
   - `/code-review high`: bugs e regras do `CLAUDE.md`/`AGENTS.md`. Nunca `max` nem `ultra` sem pedido da pessoa
     (são as revisões mais caras).
   - `/review:review main`: padrões do repositório + checklists da stack (Angular, React, TypeScript, de
     awesome-skills/code-review-skill) e aderência à spec e ao DOD da issue.
   - `/security-review`: brechas de segurança, dados pessoais (LGPD) e vazamento (segredo, token, `.env`, log).
3. **Achados:** no modo vibecoder, o agente corrige bug, violação de padrão e de segurança e revisa de novo (no máximo
   2 rodadas); o que sobrar vai para a pessoa decidir. Fora do vibecoder, mostra a lista e corrige só o que a pessoa
   aprovar. Achado adiado com aceite da pessoa vira issue nova e entra em "Pendências" como `- [x] ... → issue #N`.
4. **Registro:** com o código que vai no PR no stage (`git add`), `node scripts/revisao.mjs registrar` cria ou atualiza
   `.specs/features/<issue>-<slug>/review.md` com a assinatura do que está no stage (hash dos arquivos alterados em
   relação à `main`, sem `.specs/` e `.notebook/`); recusa se há código alterado fora do stage, e arquivo novo fora
   dele não entra. Marcar as 3 etapas e preencher achados e decisões. `node scripts/revisao.mjs status` diz se o stage
   ainda é o que foi revisado; código mudou, a assinatura muda, as etapas são desmarcadas e a revisão é refeita.
5. **Imposição:** o `pre-push` (`scripts/revisao.mjs conferir`) recusa o push sem `review.md` commitado, com etapa sem
   marcar, com pendência aberta (`- [ ]`) ou com código diferente do revisado. O resumo da revisão vai no carimbo, e o
   checklist do PR tem o item do code review (o CI reprova item sem marcar). Dispensadas: via expressa do harness
   (`chore/atualizar-harness*`) e PR de release.
6. **Proibido:** marcar etapa que não rodou, editar a assinatura à mão, apagar achado para passar ou rodar a revisão
   sobre outro conteúdo que não o que vai ser enviado.
