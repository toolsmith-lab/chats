import { expect, test } from 'claude-code/testing'

// The Claude app ends each chat's process when it restarts, so $.state is empty then. The panel
// must come back in a chat where /chats was open, and only there.
declare const setTimeout: (run: (value: unknown) => void, ms: number) => unknown // not in the kit's types

const ID = 'demo-session-1'
const KEY = `open:${ID}`
const NOW = 100 * 24 * 60 * 60 * 1000

type On = (event: string, hook: (_: unknown, e: never) => unknown) => void

const now = { id: ID }

function fakeHost(on: On, disk: Record<string, unknown>) {
  const opened: string[] = []
  on('session.start', () => ({ cwd: '/tmp' }))
  on('ui.status', () => ({ value: undefined }))
  on('command.register', () => ({ value: undefined }))
  on('session.id', () => ({ value: now.id }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('store.get', (_, e: { key: string }) => ({ value: disk[e.key] }))
  on('store.keys', () => ({ value: Object.keys(disk) }))
  on('store.set', (_, e: { key: string; value: unknown }) => {
    disk[e.key] = e.value
    return { value: undefined }
  })
  on('store.delete', (_, e: { key: string }) => {
    delete disk[e.key]
    return { value: undefined }
  })
  on('ui.open', (_, e: { id: string }) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  return opened
}

const START = { cwd: '/tmp', surface: null, isInteractive: false } as const

test('after a restart the panel opens again where /chats was open', async ($, on) => {
  const disk: Record<string, unknown> = { [KEY]: NOW - 1000 }
  const opened = fakeHost(on as unknown as On, disk)
  await $.session.start(START)
  expect(opened.includes('chat-list')).toBe(true)
  expect(disk[KEY]).toBe(NOW)
})

test('a chat where /chats was not open stays without the panel', async ($, on) => {
  const opened = fakeHost(on as unknown as On, { 'open:another-chat': NOW })
  await $.session.start(START)
  expect(opened.length).toBe(0)
})

test('/chats is remembered on disk, and old chats are forgotten', async ($, on) => {
  const disk: Record<string, unknown> = { 'open:old-chat': 1, 'open:new-chat': NOW - 5, lastUsageWindows: { at: 1 } }
  fakeHost(on as unknown as On, disk)
  await $.command.run({ command: 'chats', args: '' } as never)
  expect(disk[KEY]).toBe(NOW)
  expect('open:old-chat' in disk).toBe(false)
  expect('open:new-chat' in disk).toBe(true)
  expect('lastUsageWindows' in disk).toBe(true)
})

test('after /clear the new session id is remembered', async ($, on) => {
  const disk: Record<string, unknown> = {}
  fakeHost(on as unknown as On, disk)
  on('session.measure', () => ({ changed: [] }) as never)
  now.id = ID
  await $.command.run({ command: 'chats', args: '' } as never)
  await new Promise(done => setTimeout(done, 50)) // the first refresh ends
  now.id = 'demo-session-2'
  await $.session.measure({ changed: [] } as never)
  await new Promise(done => setTimeout(done, 50))
  expect('open:demo-session-2' in disk).toBe(true)
  now.id = ID
})

// The ✕ (ui.close) is tested by hand: the test kit cannot raise ui.close.
