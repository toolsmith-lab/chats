import { expect, mock, test } from 'claude-code/testing'

import { appLink, cleanTitle, pinnedFrom } from '../hooks/artifacts'

// The Artifacts tab: your pinned claude.ai artifacts. All titles, links and cursors here are made
// up; never put a real artifact in this repo.
const A1 = 'https://claude.ai/artifact/fakeAAA111'
const A2 = 'https://claude.ai/artifact/fakeBBB222'
const A3 = 'https://claude.ai/artifact/fakeCCC333'

const page = (rows: object[], next?: string) => JSON.stringify({ artifacts: rows, ...(next !== undefined ? { next_cursor: next } : {}) })

test('only pinned artifacts with a claude.ai link are kept', () => {
  const got = pinnedFrom(
    page(
      [
        { title: 'Pinned page', url: A1, pinned: true },
        { title: 'Not pinned', url: A2 },
        { title: 'Deleted', url: A3, pinned: true, soft_deleted: true },
        { title: 'Wrong host', url: 'https://example.com/artifact/fakeX', pinned: true },
        { title: 'Wrong scheme', url: 'javascript:alert(1)', pinned: true },
      ],
      'fake-cursor',
    ),
  )
  expect(got.items).toEqual([{ title: 'Pinned page', url: A1 }])
  expect(got.next).toBe('fake-cursor')
  expect(pinnedFrom(page([])).next).toBeUndefined()
})

test('a click opens the artifact in the Claude app', () => {
  expect(appLink(A1)).toBe('claude://claude.ai/artifact/fakeAAA111')
  expect(appLink('https://example.com/artifact/fakeX')).toBeUndefined()
  expect(appLink('https://claude.ai/artifact/fake/../x')).toBeUndefined()
})

test('a title is plain one-line text', () => {
  expect(cleanTitle('a\nb\u0007c‮d')).toBe('a b c d')
  expect(cleanTitle('')).toBe('Untitled')
  expect(cleanTitle(42)).toBe('Untitled')
  expect(cleanTitle('x'.repeat(300)).length).toBe(120)
})

const PANE = {
  plugin: 'chats-panel',
  component: 'Pane',
  requestId: 'chat-list',
  props: { title: 'Chats', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

type T = Parameters<Parameters<typeof test>[1]>
function hooks(on: T[1], arts: object) {
  on('state.get', (_, e) => {
    const k = (e as { key?: string }).key
    if (k === 'view')
      return { value: { value: { shape: 'view-4', value: { chats: [], bars: [], projects: [], projectLinks: {}, usage: '', updatedAt: 1, cacheAt: 0 } }, version: 1 } }
    const d: Record<string, unknown> = { marks: {}, groups: [], hiddenProjects: null, isOpen: true, projectOrder: [], moving: '', cardStep: '', undoDelete: null, tab: 'Pinned Artifacts', artifacts: arts }
    return { value: { value: k !== undefined && k in d ? d[k] : null, version: 1 } }
  })
  on('clock.now', () => ({ value: 1_000_000 }))
}

for (const surface of ['desktop', 'terminal'])
  test(`the Artifacts tab lists the pinned artifacts (${surface})`, async ($, on) => {
    hooks(on, { items: [{ title: 'Test page one', url: A1 }, { title: 'Test page two', url: A2 }], status: 'ok', at: 1 })
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^Browse$/ }))?.text).toBe('Browse')
    expect(await ui.find({ type: 'Text', text: /Recent chats/ })).toBeUndefined()
    const links = (await ui.findAll({})).map(n => String(((n.props as { props?: { link?: unknown } }).props ?? {}).link ?? '')).filter(l => l !== '')
    expect(links).toEqual([A1, A2])
    await ui.unmount()
  })

for (const [status, text] of [
  ['unreachable', '  artifacts not reachable'],
  ['ok', '  no pinned artifacts: pin one in the claude.ai sidebar'],
  ['unread', '  reading your pinned artifacts…'],
] as const)
  test(`the Artifacts tab with no list says so quietly (${status})`, async ($, on) => {
    hooks(on, { items: [], status, at: 1 })
    const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect((await ui.find({ type: 'Text', text }))?.text).toBe(text)
    await ui.unmount()
  })

// Picking the tab reads every page of the list from the artifacts connector. No demo mode: the
// connector is answered here with made-up pages.
test('picking the tab reads all pages, and a missing connector is quiet', async ($, on) => {
  const calls: { server: string; tool: string; args: Record<string, unknown> }[] = []
  let isDown = false
  mock.clock(on, { now: 1_700_000_000_000 })
  mock.env(on, { HOME: '/home/fake' })
  mock.store(on)
  on('fs.read', () => {
    throw new Error('no file')
  })
  on('fs.exists', () => ({ value: false }))
  const written = new Map<string, string>()
  on('fs.write', (_, e) => {
    written.set(e.path, e.text)
    return { value: undefined }
  })
  on('fs.list', () => ({ value: [] }))
  on('fs.stat', () => {
    throw new Error('no file')
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('command.register', () => ({ value: { command: 'chats' } }))
  on('ui.toast', () => ({ value: undefined }))
  on('process.run', () => {
    throw new Error('nothing may open')
  })
  on('mcp.call', (_, e) => {
    const c = e as unknown as { server: string; tool: string; args: Record<string, unknown> }
    if (c.server !== 'claude-artifacts') throw new Error('not connected')
    calls.push(c)
    if (isDown) throw new Error('not connected')
    const text =
      c.args.cursor === undefined
        ? page([{ title: 'Test page one', url: A1, pinned: true }, { title: 'Not pinned', url: A2 }], 'fake-next')
        : page([{ title: 'Test page three', url: A3, pinned: true }])
    return { value: { isError: false, content: [{ type: 'text', text: '<notice/>' }, { type: 'text', text }] } }
  })

  await $.command.run({ command: 'chats', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-Pinned Artifacts' })
  expect(calls.map(c => c.args.cursor ?? '')).toEqual(['', 'fake-next'])
  const links = async () => (await ui.findAll({})).map(n => String(((n.props as { props?: { link?: unknown } }).props ?? {}).link ?? '')).filter(l => l.includes('/artifact/'))
  expect(await links()).toEqual([A1, A3])

  // The gear of a pinned artifact: Bold and Important, kept in marks.json under its id.
  const lineOf = async (url: string) => (await ui.findAll({})).find(n => ((n.props as { props?: { link?: unknown } }).props ?? {}).link === url)
  await ui.press({ key: 'more-art-fakeaaa111-btn' })
  expect((await ui.find({ type: 'Text', text: 'Mark' }))?.text).toBe('Mark')
  await ui.press({ key: 'am-imp-fakeaaa111-btn' })
  const marksFile = [...written.entries()].find(([k]) => k.endsWith('/marks.json'))?.[1] ?? '{}'
  expect(JSON.parse(marksFile)).toEqual({ fakeaaa111: { important: true } })
  expect(((await lineOf(A1))?.props as { props?: { isImportant?: unknown } }).props?.isImportant).toBe(true)
  expect(((await lineOf(A3))?.props as { props?: { isImportant?: unknown } }).props?.isImportant).toBe(false)

  // The connector goes away: one quiet line, no error, no old list.
  isDown = true
  await ui.press({ key: 'refresh' })
  expect((await ui.find({ type: 'Text', text: '  artifacts not reachable' }))?.text).toBe('  artifacts not reachable')
  expect(await links()).toEqual([])
  await ui.unmount()
})
