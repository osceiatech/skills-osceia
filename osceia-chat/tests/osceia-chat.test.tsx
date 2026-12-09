import { describe, expect, test } from 'claude-code/testing'

const VIEWPORT = { columns: 100, rows: 30, isFullscreen: true } as const

describe('osceia-chat', () => {
  test('resposta do assistente ganha marcador e texto recuado', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AssistantMessage',
      props: { text: 'Olá, **mundo**', isFirstOfReply: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: '●' })).toBeDefined()
    expect(await ui.find({ type: 'Markdown', text: /Olá/ })).toBeDefined()
    await ui.unmount()
  })

  test('bloco seguinte da mesma resposta não repete o marcador', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AssistantMessage',
      props: { text: 'continua', isFirstOfReply: false },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: '●' })).toBeUndefined()
    await ui.unmount()
  })

  test('bloco de código da resposta vira cartão com linguagem e numeração, e a prosa segue em Markdown', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AssistantMessage',
      props: { text: 'Antes do código:\n\n```TypeScript\nconst x = signal(0)\n```\n\nDepois do código.', isFirstOfReply: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Markdown', text: /Antes do código/ })).toBeDefined()
    expect(await ui.find({ type: 'Markdown', text: /Depois do código/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'typescript' })).toBeDefined()
    expect(await ui.find({ type: 'Code', text: 'const x = signal(0)' })).toBeDefined()
    expect(await ui.find({ type: 'Markdown', text: /```/ })).toBeUndefined()
    await ui.unmount()
  })

  test('cerca sem fechamento fica no texto, como o Markdown a mostraria', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AssistantMessage',
      props: { text: 'texto\n```js\nsem fim', isFirstOfReply: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    expect(await ui.find({ type: 'Markdown', text: /sem fim/ })).toBeDefined()
    await ui.unmount()
  })

  test('fora do terminal a resposta fica inteira no Markdown, com os blocos nativos da superfície', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'desktop',
      component: 'AssistantMessage',
      props: { text: 'oi\n```ts\nconst y = 1\n```', isFirstOfReply: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Code' })).toBeUndefined()
    expect(await ui.find({ type: 'Markdown', text: /const y = 1/ })).toBeDefined()
    await ui.unmount()
  })

  test('bloco de código fechado durante a resposta vira o mesmo cartão', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'CodeBlock',
      props: { language: 'bash', source: 'npm test', isClosed: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: 'bash' })).toBeDefined()
    expect(await ui.find({ type: 'Code', text: 'npm test' })).toBeDefined()
    await ui.unmount()
  })

  test('pergunta ganha cartão acima da caixa com o número de decisões e os temas', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AskUserQuestion',
      props: {
        tool: 'AskUserQuestion',
        questions: [
          { question: 'Onde colocar?', header: 'Onde', multiSelect: false, options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] },
          { question: 'Qual visual?', header: 'Código', multiSelect: false, options: [{ label: 'C', description: 'c' }, { label: 'D', description: 'd' }] },
        ],
      },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: /2 decisões suas/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /1\. Onde {3}2\. Código/ })).toBeDefined()
    await ui.unmount()
  })

  test('mensagem da pessoa aparece em bloco com o texto digitado', async $ => {
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'UserMessage',
      props: { text: 'crie o painel', origin: { kind: 'composer' }, isExpanded: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: 'crie o painel' })).toBeDefined()
    await ui.unmount()
  })

  const BAND = {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 90,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  } as const

  test('faixa mostra a marca e mantém a faixa de outro plugin abaixo', async ($, on) => {
    on('ui.render', { component: 'AbovePrompt' }, ($$, e) => {
      const { Text } = $$.ui.resolve(e)

      return <Text>faixa-de-baixo</Text>
    })
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AbovePrompt',
      props: BAND,
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: /OSCEIA/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'faixa-de-baixo' })).toBeDefined()
    await ui.unmount()
  })

  test('cede o lugar enquanto um questionário ocupa a faixa', async ($, on) => {
    on('ui.render', { component: 'AbovePrompt' }, ($$, e) => {
      const { Text } = $$.ui.resolve(e)

      return <Text>faixa-de-baixo</Text>
    })
    const ui = await $.ui.mount({
      plugin: 'osceia-chat',
      surface: 'terminal',
      component: 'AbovePrompt',
      props: { ...BAND, hasSurvey: true },
      viewport: VIEWPORT,
    })

    expect(await ui.find({ type: 'Text', text: /OSCEIA/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'faixa-de-baixo' })).toBeDefined()
    await ui.unmount()
  })
})
