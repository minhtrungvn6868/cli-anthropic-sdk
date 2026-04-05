import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

import { spawn } from 'node:child_process'
import { makeMockProcess } from '../../helpers/mock-child-process.js'
import { TerminalGeminiAdapter } from '../../../src/adapters/terminal-gemini.js'
import type { AgentContext, AdapterConfig } from '../../../src/adapters/types.js'

const mockSpawn = vi.mocked(spawn)

function makeContext(): AgentContext {
  return {
    role: 'test-agent',
    projectInfo: { id: 'p1', name: 'test' },
    availableTools: [],
    recentMessages: [],
  }
}

function makeConfig(overrides: Partial<AdapterConfig> = {}): AdapterConfig {
  return {
    type: 'terminal-gemini',
    model: 'gemini-2.0-flash',
    timeout: 5000,
    ...overrides,
  }
}

describe('TerminalGeminiAdapter', () => {
  let proc: ReturnType<typeof makeMockProcess>

  beforeEach(() => {
    proc = makeMockProcess()
    mockSpawn.mockReturnValue(proc as unknown as ReturnType<typeof spawn>)
  })

  afterEach(() => vi.clearAllMocks())

  it('type is terminal-gemini', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig())
    expect(adapter.type).toBe('terminal-gemini')
  })

  it('init sets adapter ready', async () => {
    const adapter = new TerminalGeminiAdapter()
    expect(adapter.isReady()).toBe(false)
    await adapter.init(makeConfig())
    expect(adapter.isReady()).toBe(true)
  })

  it('send() spawns gemini with --model and prompt as final arg (non-interactive)', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('What is 2+2?', makeContext())

    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('4\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)

    expect(mockSpawn).toHaveBeenCalledWith(
      'gemini',
      ['--model', 'gemini-2.0-flash', '--prompt', 'What is 2+2?'],
      expect.any(Object),
    )
    expect(proc.stdin.write).not.toHaveBeenCalled()
    expect(chunks).toEqual(['4'])
  })

  it('send() uses default model gemini-2.0-flash when model not specified', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig({ model: undefined }))

    const gen = adapter.send('hi', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('hello\n'))
      proc.emit('close', 0, null)
    })
    for await (const _ of gen) { /* consume */ }

    expect(mockSpawn).toHaveBeenCalledWith(
      'gemini',
      ['--model', 'gemini-2.0-flash', '--prompt', 'hi'],
      expect.any(Object),
    )
  })

  it('send() streams multi-line output line-by-line', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('list', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('line1\nline2\nline3\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual(['line1', 'line2', 'line3'])
  })

  it('send() throws on non-zero exit code', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('bad', makeContext())
    setImmediate(() => proc.emit('close', 1, null))

    await expect(gen.next()).rejects.toThrow(/exited with code 1/)
  })

  it('send() throws on timeout', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig({ timeout: 50 }))

    const gen = adapter.send('slow', makeContext())
    await expect(gen.next()).rejects.toThrow(/timeout/i)
    expect(proc.kill).toHaveBeenCalled()
  })

  it('send() throws if called before init()', async () => {
    const adapter = new TerminalGeminiAdapter()
    const gen = adapter.send('hello', makeContext())
    await expect(gen.next()).rejects.toThrow(/not initialized/)
  })

  it('send() logs stderr without throwing', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hi', makeContext())
    setImmediate(() => {
      proc.stderr.emit('data', 'some warning')
      proc.stdout.emit('data', Buffer.from('ok\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual(['ok'])
  })

  it('send() uses default timeout when not specified', async () => {
    const adapter = new TerminalGeminiAdapter()
    await adapter.init(makeConfig({ timeout: undefined }))

    const gen = adapter.send('hi', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('result\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual(['result'])
  })
})
