import { atom, read, update } from 'claude-code'
import type { ElementTable, Register } from 'claude-code'

// As cores da marca, as do site da OSCEIA; fixas, para a marca não mudar com o tema escolhido.
const MARINHO = '#101840'
const VERDE = '#00CA6A'
const DOURADO = '#FBC26E'

const isMarcaVisivel = atom({ plugin: 'osceia-chat', key: 'isMarcaVisivel' } as const, true)

type Trecho = { tipo: 'texto'; texto: string } | { tipo: 'codigo'; linguagem: string; fonte: string }

// Separa a resposta em prosa e blocos de código cercados (``` ou ~~~ no início da linha, até 3 espaços),
// para cada bloco virar um cartão. Cerca sem fechamento fica no texto, como o Markdown a mostraria.
const separarTrechos = (texto: string): Trecho[] => {
  const linhas = texto.split('\n')
  const trechos: Trecho[] = []
  let prosa: string[] = []
  const fecharProsa = () => {
    if (prosa.join('').trim()) trechos.push({ tipo: 'texto', texto: prosa.join('\n') })
    prosa = []
  }
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i] ?? ''
    const abertura = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/.exec(linha)
    if (abertura) {
      const cerca = abertura[1] ?? '```'
      const fechamento = new RegExp(`^ {0,3}\\${cerca[0]}{${cerca.length},}\\s*$`)
      const fim = linhas.findIndex((l, j) => j > i && fechamento.test(l))
      if (fim > i) {
        fecharProsa()
        trechos.push({ tipo: 'codigo', linguagem: (abertura[2] ?? '').toLowerCase(), fonte: linhas.slice(i + 1, fim).join('\n') })
        i = fim
        continue
      }
    }
    prosa.push(linha)
  }
  fecharProsa()
  return trechos
}

// Bloco de código como cartão, ao estilo do Claude Desktop: borda arredondada, a linguagem no topo e
// o código com o realce e a numeração de linhas do próprio Claude Code. Só desenho: /copy copia o código.
type ElementosDoCartao = Pick<ElementTable<'terminal'>, 'Box' | 'Text' | 'Code'>
const cartaoDeCodigo = ({ Box, Text, Code }: ElementosDoCartao, linguagem: string, fonte: string) => (
  <Box flexDirection="column" borderStyle="round" borderColor="subtle" paddingX={1}>
    <Text color={VERDE} bold>
      {linguagem || 'texto'}
    </Text>
    {fonte ? <Code source={fonte} language={linguagem || undefined} startLine={1} /> : <Text dimColor>(vazio)</Text>}
  </Box>
)

// Respiro no chat: uma linha em branco entre as mensagens, o texto recuado sob o marcador e a
// mensagem da pessoa em bloco sombreado, como o Codex. Só desenho: a conversa guardada não muda.
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'osceia-marca',
      description: 'Mostra ou oculta a faixa da marca OSCEIA acima do prompt',
    })
    $.ui.status('OSCEIA')
    $.ui.toast('OSCEIA Chat ativo · /osceia-marca oculta a faixa')

    return next(e)
  })

  on('command.run', { command: 'osceia-marca' }, async $ => {
    const isVisivel = await update($, isMarcaVisivel, atual => !atual)

    return { text: isVisivel ? 'Faixa OSCEIA visível.' : 'Faixa OSCEIA oculta.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const abaixo = await next(e)

    if (e.props.hasSurvey || !(await read($, isMarcaVisivel))) {
      return abaixo
    }
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Box>
          <Text backgroundColor={MARINHO} color={VERDE} bold>
            {' OSCEIA '}
          </Text>
          <Text color={DOURADO}> ▪ </Text>
          <Text dimColor>chat</Text>
        </Box>
        {abaixo}
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e) => {
    const { Box, Text, Markdown } = $.ui.resolve(e)
    const { text, isFirstOfReply } = e.props
    // Cartões de código só no terminal: o Desktop e os demais já desenham os blocos do jeito deles.
    const corpo =
      e.surface === 'terminal'
        ? separarTrechos(text).map(trecho =>
            trecho.tipo === 'texto' ? <Markdown text={trecho.texto} /> : cartaoDeCodigo($.ui.resolve(e), trecho.linguagem, trecho.fonte),
          )
        : <Markdown text={text} />

    return (
      <Box flexDirection="row" marginTop={isFirstOfReply ? 1 : 0} marginBottom={1} paddingRight={2}>
        <Box width={3}>
          <Text color="claude">{isFirstOfReply ? '●' : ' '}</Text>
        </Box>
        <Box flexGrow={1} flexDirection="column">
          {corpo}
        </Box>
      </Box>
    )
  })

  // Enquanto a resposta chega, o bloco aberto corre como o Claude Code o mostra; fechado, vira o mesmo cartão.
  on('ui.render', { component: 'CodeBlock' }, async ($, e, next) => {
    if (!e.props.isClosed) {
      return next(e)
    }
    return cartaoDeCodigo($.ui.resolve(e), e.props.language, e.props.source)
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    // Notificações e mensagens de outros agentes ficam como o Claude Code as desenha.
    if (e.props.origin.kind !== 'composer' || !e.props.isExpanded) {
      return next(e)
    }
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box marginTop={1} marginBottom={1} paddingX={2} paddingY={1} backgroundColor="userMessageBackground">
        <Text color="text">{e.props.text}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const drawn = await next(e)
    const { Box } = $.ui.resolve(e)

    return (
      <Box marginTop={1} paddingLeft={3}>
        {drawn}
      </Box>
    )
  })
}
