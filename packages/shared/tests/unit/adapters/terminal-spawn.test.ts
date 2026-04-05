import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { EventEmitter } from 'node:events'

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

import { spawn } from 'node:child_process'
import { makeMockProcess } from '../../helpers/mock-child-process.js'
import { TerminalSpawnAdapter } from '../../../src/adapters/terminal-spawn.js'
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
    type: 'terminal-spawn',
    command: 'echo',
    args: [],
    timeout: 5000,
    ...overrides,
  }
}

describe('TerminalSpawnAdapter', () => {
  let proc: ReturnType<typeof makeMockProcess>

  beforeEach(() => {
    proc = makeMockProcess()
    mockSpawn.mockReturnValue(proc as unknown as ReturnType<typeof spawn>)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('isReady() returns false before init', () => {
    const adapter = new TerminalSpawnAdapter()
    expect(adapter.isReady()).toBe(false)
  })

  it('init() sets adapter to ready with valid config', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())
    expect(adapter.isReady()).toBe(true)
    expect(adapter.type).toBe('terminal-spawn')
  })

  it('init() throws if command is missing', async () => {
    const adapter = new TerminalSpawnAdapter()
    await expect(adapter.init(makeConfig({ command: '' }))).rejects.toThrow(/command/)
  })

  it('send() writes message to stdin and yields stdout lines', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hello', makeContext())

    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('line one\nline two\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const chunk of gen) {
      chunks.push(chunk)
    }

    expect(proc.stdin.write).toHaveBeenCalledWith('hello\n')
    expect(chunks).toEqual(['line one', 'line two'])
  })

  it('send() kills process and throws on timeout', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig({ timeout: 50 }))

    const gen = adapter.send('hello', makeContext())

    const result = gen.next()
    await expect(result).rejects.toThrow(/timeout/i)
    expect(proc.kill).toHaveBeenCalled()
  })

  it('send() throws if process exits with non-zero code', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hello', makeContext())

    setImmediate(() => {
      proc.emit('close', 1, null)
    })

    await expect(gen.next()).rejects.toThrow(/exited with code 1/)
  })

  it('send() logs stderr but does not throw', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hi', makeContext())

    setImmediate(() => {
      proc.stderr.emit('data', Buffer.from('some warning'))
      proc.stdout.emit('data', Buffer.from('ok\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const chunk of gen) {
      chunks.push(chunk)
    }
    expect(chunks).toEqual(['ok'])
  })

  it('stop() kills the process if running', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    adapter.send('hello', makeContext()).next().catch(() => {})

    await adapter.stop()
    expect(adapter.isReady()).toBe(false)
  })

  it('send() respawns process if it has died', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    const gen1 = adapter.send('first', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('response1\n'))
      proc.emit('close', 0, null)
    })
    const chunks1: string[] = []
    for await (const c of gen1) chunks1.push(c)
    expect(chunks1).toEqual(['response1'])

    const proc2 = makeMockProcess()
    mockSpawn.mockReturnValue(proc2 as unknown as ReturnType<typeof spawn>)

    const gen2 = adapter.send('second', makeContext())
    setImmediate(() => {
      proc2.stdout.emit('data', Buffer.from('response2\n'))
      proc2.emit('close', 0, null)
    })
    const chunks2: string[] = []
    for await (const c of gen2) chunks2.push(c)
    expect(chunks2).toEqual(['response2'])
    expect(mockSpawn).toHaveBeenCalledTimes(2)
  })

  it('send() throws if called before init()', async () => {
    const adapter = new TerminalSpawnAdapter()
    const gen = adapter.send('hello', makeContext())
    await expect(gen.next()).rejects.toThrow(/not initialized/)
  })

  it('send() propagates process error events', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hello', makeContext())

    setImmediate(() => {
      proc.emit('error', new Error('spawn ENOENT'))
    })

    await expect(gen.next()).rejects.toThrow(/spawn ENOENT/)
  })

  it('send() uses default 60s timeout when timeout not specified in config', async () => {
    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig({ timeout: undefined }))

    const gen = adapter.send('hello', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('ok\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual(['ok'])
  })

  it('spawnProcess() with null stdout/stderr does not crash', async () => {
    const nullProc = makeMockProcess()
    ;(nullProc as unknown as Record<string, unknown>).stdout = null
    ;(nullProc as unknown as Record<string, unknown>).stderr = null
    mockSpawn.mockReturnValueOnce(nullProc as unknown as ReturnType<typeof spawn>)

    const adapter = new TerminalSpawnAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hello', makeContext())
    setImmediate(() => {
      nullProc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual([])
  })
})
