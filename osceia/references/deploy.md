# Deploy — regras para qualquer provedor e modelos de workflow

O harness **não exige** provedor nem forma de deploy. Cada projeto descreve na seção 6 do `.agents/harness.config` (seção do
projeto, que a atualização do harness nunca altera) como publica: workflow (Azure Static Web Apps, Firebase Hosting ou outro),
script manual ou nenhum. O `bootstrap-harness.mjs` detecta o que existe e preenche a primeira linha da seção 6.

O que vale sempre, qualquer que seja o provedor, está abaixo. Mudar o deploy (criar, desligar, trocar de provedor, ligar preview)
é decisão da pessoa responsável, registrada no `.notebook/` do projeto.

## Regras de segurança

| Regra | Por quê |
|---|---|
| Só `push` na `main` publica em produção | A `main` só recebe código por PR verificado (pre-push + carimbo + `checar-pr`) |
| Preview de PR só sem dado pessoal no app e com decisão registrada | O preview é uma URL pública com o código da branch; app com dado de criança/candidato não tem preview |
| `permissions` mínimas: `contents: read` (+ `pull-requests: write` só com preview) | O `GITHUB_TOKEN` do job não precisa escrever no repo |
| Credencial só em secret, com o menor papel que publica | Ex.: token de implantação do Static Web App; service account com **Firebase Hosting Admin**, nunca Owner/Editor |
| Primeiro passo confere se o secret existe e falha com mensagem dizendo onde criá-lo | Sem isso o erro aparece no meio da action, com mensagem do provedor |
| Valor de produção do build (URL da API etc.) no `env` do workflow ou em variável de repo, conferido no `dist/` antes de publicar | O Vite/Angular leem `.env` local no build: sem a conferência, o valor de desenvolvimento pode ir para o ar |
| Deploy manual só como emergência (ou quando o projeto não tem workflow): pela pessoa, só da `main` atualizada, árvore limpa, depois da verificação | Evita publicar branch, código não commitado ou não verificado |
| O agente nunca publica, não dispara workflow, não mexe em secret nem em DNS | Seção 1 e 6 do `harness.config` |

## Regras de eficiência (minutos de Actions)

| Regra | Por quê |
|---|---|
| O workflow só faz `npm ci`, build e deploy | Lint, `tsc`, testes, scan e revisão por IA já rodaram no `pre-push`; o carimbo prova (ver `governance-hooks.md`) |
| `concurrency` por ref; cancelar o anterior só em PR, **nunca na `main`** | Dois merges seguidos publicam em fila; um deploy de produção não fica pela metade |
| Com preview: deploy de PR só em `opened`, `synchronize`, `reopened` + job que fecha o preview em `closed` | Editar título/corpo do PR não gasta build; preview não fica órfão |
| O `ci.yml` só confere (carimbo, checklist, issue), sem instalar dependências | Segundos por PR em vez de minutos |

## Modelo: Firebase Hosting

Um site; o `firebase.json` tem `"site"` e o `.firebaserc` o projeto. Mais de um site: um passo de deploy por `target`.

```yaml
name: Deploy Firebase Hosting

# Só push na main: PR não publica nem cria preview. Testes rodam na máquina (pre-push + carimbo); aqui só build e deploy.
# O merge do PR de release ("chore: release X.Y.Z") também é um push na main e publica.
on:
  push:
    branches:
      - main

concurrency:
  group: deploy-${{ github.ref }}
  cancel-in-progress: false

permissions:
  contents: read

jobs:
  build-e-deploy:
    runs-on: ubuntu-latest
    env:
      # Só se o app tiver URL de API. Sem valor padrão: um exemplo como fallback iria para o ar e passaria na conferência
      # do dist/ (o próprio valor está no build). Fallback só com a URL real de produção e decisão registrada.
      VITE_API_URL: ${{ vars.VITE_API_URL_PRODUCAO }}
    steps:
      - name: Conferir secret e variável
        env:
          CONTA_DE_SERVICO: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_<PROJETO> }}
        run: |
          if [ -z "$CONTA_DE_SERVICO" ]; then
            echo "::error::Crie o secret FIREBASE_SERVICE_ACCOUNT_<PROJETO> (service account com Firebase Hosting Admin) em Settings > Secrets and variables > Actions."
            exit 1
          fi
          if [ -z "$VITE_API_URL" ]; then
            echo "::error::Crie a variável VITE_API_URL_PRODUCAO (URL da API de produção) em Settings > Secrets and variables > Actions > Variables."
            exit 1
          fi
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - name: Conferir a URL da API no build
        run: |
          grep -rqF "$VITE_API_URL" dist/ || { echo "::error::O build não contém $VITE_API_URL. Deploy cancelado."; exit 1; }
      - uses: FirebaseExtended/action-hosting-deploy@v0
        with:
          firebaseServiceAccount: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_<PROJETO> }}
          projectId: <projeto-firebase>
          channelId: live
```

Exemplos reais: `IEEEB/ieeb` (dois sites por `target`), `IEEEB/ieeb-aluno`, `IEEEB/EBsistemaeducacional` (com as duas conferências).

## Modelo: Azure Static Web Apps

Build explícito e envio do `dist` pronto (`skip_app_build: true`). O bloco de preview de PR só entra com decisão registrada e app
sem dado pessoal; sem preview, apague o gatilho `pull_request`, o job `fechar-preview` e a permissão `pull-requests: write`.

```yaml
name: Deploy Azure Static Web Apps

on:
  push:
    branches:
      - main
  # Só com preview de PR decidido (sem dado pessoal):
  # pull_request:
  #   types: [opened, synchronize, reopened, closed]
  #   branches:
  #     - main

concurrency:
  group: deploy-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

permissions:
  contents: read

jobs:
  build-e-deploy:
    if: github.event_name == 'push' || github.event.action != 'closed'
    runs-on: ubuntu-latest
    # Com preview: permissions: { contents: read, pull-requests: write }
    steps:
      - name: Conferir secret do Static Web App
        env:
          SWA_TOKEN: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
        run: |
          if [ -z "$SWA_TOKEN" ]; then
            echo "::error::Crie o secret AZURE_STATIC_WEB_APPS_API_TOKEN (token de implantação do Static Web App) em Settings > Secrets and variables > Actions."
            exit 1
          fi
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: Azure/static-web-apps-deploy@v1
        with:
          azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
          repo_token: ${{ secrets.GITHUB_TOKEN }}
          action: upload
          app_location: dist/<app>/browser
          api_location: ''
          skip_app_build: true
          output_location: ''

  # fechar-preview:
  #   if: github.event_name == 'pull_request' && github.event.action == 'closed'
  #   runs-on: ubuntu-latest
  #   steps:
  #     - uses: Azure/static-web-apps-deploy@v1
  #       with:
  #         azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
  #         action: close
```

Exemplo real: `IEEEB/seb-observar` (workflow desligado por decisão: só `workflow_dispatch`).

## Deploy manual (script)

Quando o projeto não tem workflow, ou como emergência: um script (`npm run deploy:<alvo>`) que recusa branch diferente da `main`
e árvore suja, roda a verificação da seção 2, faz o build com o valor de produção, confere o `dist/` e publica. Exemplo:
`IEEEB/EBsistemaeducacional`, `scripts/deploy-firebase.sh`.

## Sem deploy

Biblioteca, protótipo ou projeto ainda sem hospedagem: a seção 6 diz "sem deploy" e quem decide quando houver.
