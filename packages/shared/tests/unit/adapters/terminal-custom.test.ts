import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

import { spawn } from 'node:child_process'
import { makeMockProcess } from '../../helpers/mock-child-process.js'
import { TerminalCustomAdapter, type CustomTerminalConfig } from '../../../src/adapters/terminal-custom.js'
import type { AgentContext } from '../../../src/adapters/types.js'

const mockSpawn = vi.mocked(spawn)

function makeContext(): AgentContext {
  return {
    role: 'test-agent',
    projectInfo: { id: 'p1', name: 'test' },
    availableTools: [],
    recentMessages: [],
  }
}

function makeConfig(overrides: Partial<CustomTerminalConfig> = {}): CustomTerminalConfig {
  return {
    type: 'terminal-custom',
    command: 'mycli',
    args: [],
    inputMode: 'stdin',
    outputFormat: 'streaming',
    timeout: 5000,
    ...overrides,
  }
}

describe('TerminalCustomAdapter', () => {
  let proc: ReturnType<typeof makeMockProcess>

  beforeEach(() => {
    proc = makeMockProcess()
    mockSpawn.mockReturnValue(proc as unknown as ReturnType<typeof spawn>)
  })

  afterEach(() => vi.clearAllMocks())

  it('type is terminal-custom', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig())
    expect(adapter.type).toBe('terminal-custom')
  })

  it('init throws if command is missing', async () => {
    const adapter = new TerminalCustomAdapter()
    await expect(adapter.init(makeConfig({ command: '' }))).rejects.toThrow(/command/)
  })

  it('inputMode=stdin writes message to stdin', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig({ inputMode: 'stdin' }))

    const gen = adapter.send('hello', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('world\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)

    expect(proc.stdin.write).toHaveBeenCalledWith('hello\n')
    expect(chunks).toEqual(['world'])
  })

  it('inputMode=args passes message as final argument (does not write stdin)', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig({ inputMode: 'args', args: ['--run'] }))

    const gen = adapter.send('do something', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('done\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)

    expect(mockSpawn).toHaveBeenCalledWith(
      'mycli',
      ['--run', 'do something'],
      expect.any(Object),
    )
    expect(proc.stdin.write).not.toHaveBeenCalled()
    expect(chunks).toEqual(['done'])
  })

  it('outputFormat=full waits for exit before yielding all output', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig({ outputFormat: 'full' }))

    const gen = adapter.send('query', makeContext())
    setImmediate(() => {
      proc.stdout.emit('data', Buffer.from('part1\npart2\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual(['part1', 'part2'])
  })

  it('throws on timeout', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig({ timeout: 50 }))

    const gen = adapter.send('slow', makeContext())
    await expect(gen.next()).rejects.toThrow(/timeout/i)
  })

  it('throws on non-zero exit', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('fail', makeContext())
    setImmediate(() => proc.emit('close', 3, null))
    await expect(gen.next()).rejects.toThrow(/exited with code 3/)
  })

  it('stderr emits Buffer without throwing', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hi', makeContext())
    setImmediate(() => {
      proc.stderr.emit('data', Buffer.from('a warning'))
      proc.stdout.emit('data', Buffer.from('ok\n'))
      proc.emit('close', 0, null)
    })

    const chunks: string[] = []
    for await (const c of gen) chunks.push(c)
    expect(chunks).toEqual(['ok'])
  })

  it('propagates process error events', async () => {
    const adapter = new TerminalCustomAdapter()
    await adapter.init(makeConfig())

    const gen = adapter.send('hi', makeContext())
    setImmediate(() => proc.emit('error', new Error('spawn ENOENT')))

    await expect(gen.next()).rejects.toThrow(/spawn ENOENT/)
  })
})
