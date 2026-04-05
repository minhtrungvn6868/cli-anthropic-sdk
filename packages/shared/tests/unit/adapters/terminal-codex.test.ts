import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

import { spawn } from 'node:child_process'
import { makeMockProcess } from '../../helpers/mock-child-process.js'
import { TerminalCodexAdapter } from '../../../src/adapters/terminal-codex.js'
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
    type: 'terminal-codex',
    timeout: 5000,
    ...overrides,
  }
}

describe('TerminalCodexAdapter', () => {
  let proc: ReturnType<typeof makeMockProcess>

  beforeEach(() => {
    proc = makeMockProcess()
    mockSpawn.mockReturnValue(proc as unknown as ReturnType<typeof spawn>)
  })

  afterEach(() => vi.clearAllMocks())

  it('type is terminal-codex', async () => {
    const adapter = new TerminalCodexAdapter()
    await adapter.init(makeConfig())
    expect(adapter.type).toBe('terminal-codex')
  })

  it('init sets adapter ready', async () => {
    const adapter = new TerminalCodexAdapter()
    await adapter.init(makeConfig())
    expect(adapter.isReady()).toBe(true)
  })

  it('send() spawns codex with --full-auto by default and writes to stdin', async () => {
    const adapter = new TerminalCodexAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('fix the bug', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('fixed\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)

    expect(mockSpawn).toHaveBeenCalledWith(
      'codex',
      ['--full-auto'],
      expect.any(Object),
    )
    expect(proc.stdin.write).toHaveBeenCalledWith('fix the bug\n')
    expect(chunks).toEqual(['fixed'])
  })

  it('send() respects custom args from config', async () => {
    const adapter = new TerminalCodexAdapter()
    await adapter.init({ ...makeConfig(), args: ['--quiet'] } as AdapterConfig)

    const gen = adapter.send('hello', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('hi\n'))
      proc.emit('close', 0, null)
    })
    for await (const _ of gen) { /* consume */ }

    expect(mockSpawn).toHaveBeenCalledWith('codex', ['--quiet'], expect.any(Object))
  })

  it('send() throws on timeout', async () => {
    const adapter = new TerminalCodexAdapter()
    await adapter.init(makeConfig({ timeout: 50 }))

    const gen = adapter.send('slow', makeContext())
    await expect(gen.next()).rejects.toThrow(/timeout/i)
    expect(proc.kill).toHaveBeenCalled()
  })

  it('send() throws on non-zero exit', async () => {
    const adapter = new TerminalCodexAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('bad', makeContext())
    setImmediate(() => proc.emit('close', 2, null))
    await expect(gen.next()).rejects.toThrow(/exited with code 2/)
  })

  it('send() throws if called before init()', async () => {
    const adapter = new TerminalCodexAdapter()
    const gen = adapter.send('hello', makeContext())
    await expect(gen.next()).rejects.toThrow(/not initialized/)
  })
})
