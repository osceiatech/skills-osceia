# osceia-chat

Mod do Claude Code com o tema **OSCEIA Chat** e a marca da OSCEIA no terminal.

- **Tema:** azul-marinho `#101840`, verde `#00CA6A` e dourado `#FBC26E`, as cores do site. Escolha em `/theme`.
- **Chat com respiro:** linha em branco entre as mensagens, texto recuado sob o marcador `●` e a mensagem da pessoa em bloco sombreado.
- **Blocos de código em cartão (terminal):** cada bloco ``` da resposta vira um cartão de borda arredondada, com a linguagem no topo e o código com o realce e a numeração de linhas do Claude Code. Enquanto a resposta chega, o bloco corre normal e vira cartão ao fechar. `/copy` copia só o código. No Desktop, os blocos ficam com o visual nativo do app.
- **Perguntas com contexto (terminal):** quando o Claude faz perguntas (AskUserQuestion), um cartão acima da caixa mostra quantas decisões são e o tema de cada uma, como no Desktop. A caixa com as opções é do Claude Code: um mod não consegue redesenhá-la.
- **Marca:** faixa ` OSCEIA ▪ chat` acima do prompt (a faixa de outro plugin, como a do Zen mode, fica logo abaixo), entrada `OSCEIA` na linha de status e um aviso ao abrir a sessão.
- **`/osceia-marca`:** mostra ou oculta a faixa.

O mascote do Claude Code é recolorido, mas a imagem em si não pode ser trocada por um mod.

## Instalar

```bash
/plugin marketplace add osceiatech/skills-osceia
/plugin install osceia-chat --marketplace osceiatech/skills-osceia
```

## Aviso da organização na abertura (opcional)

A mensagem de abertura é uma configuração, não de plugin. Para ter uma, ponha em `~/.claude/settings.json`
(ou no `.claude/settings.json` do projeto):

```json
{ "companyAnnouncements": ["OSCEIA · bem-vindo ao ambiente de desenvolvimento"] }
```

## Verificar

```bash
claude plugin validate .
claude plugin test .
```
