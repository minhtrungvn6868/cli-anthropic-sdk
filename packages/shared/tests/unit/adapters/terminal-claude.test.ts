import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))
vi.mock('node:readline', () => ({ createInterface: vi.fn() }))

import { spawn } from 'node:child_process'
import * as readline from 'node:readline'
import { EventEmitter } from 'node:events'
import { TerminalClaudeAdapter } from '../../../src/adapters/terminal-claude.js'
import type { AgentContext } from '../../../src/adapters/types.js'

const mockSpawn = vi.mocked(spawn)
const mockCreateInterface = vi.mocked(readline.createInterface)

// ── helpers ────────────────────────────────────────────────────────────────

function makeMockProcess() {
  const proc = new EventEmitter() as any
  proc.stdin = { write: vi.fn(), end: vi.fn() }
  proc.stdout = Object.assign(new EventEmitter(), { setEncoding: vi.fn() })
  proc.stderr = Object.assign(new EventEmitter(), { setEncoding: vi.fn() })
  proc.pid = 9999
  proc.killed = false
  proc.exitCode = null
  proc.kill = vi.fn((signal?: string) => {
    proc.killed = true
    proc.emit('exit', null, signal ?? 'SIGTERM')
  })
  return proc
}

/** Returns a fake readline.Interface backed by an EventEmitter.
 *  Tests emit 'line' events on it to simulate stdout lines. */
function makeMockRl() {
  const rl = new EventEmitter() as any
  rl.close = vi.fn()
  return rl
}

function makeContext(): AgentContext {
  return {
    role: 'test-agent',
    projectInfo: { id: 'p1', name: 'test' },
    availableTools: [],
    recentMessages: [],
  }
}

/** Emit a stream-json line on the mock readline interface */
function emitLine(rl: EventEmitter, event: object) {
  rl.emit('line', JSON.stringify(event))
}

function resultSuccess(text = 'done') {
  return { type: 'result', subtype: 'success', result: text, session_id: 'sess-1' }
}

// ── setup ──────────────────────────────────────────────────────────────────

let proc: ReturnType<typeof makeMockProcess>
let rl: ReturnType<typeof makeMockRl>

beforeEach(() => {
  proc = makeMockProcess()
  rl = makeMockRl()
  mockSpawn.mockReturnValue(proc)
  mockCreateInterface.mockReturnValue(rl)
})

afterEach(() => vi.clearAllMocks())

// ── tests ──────────────────────────────────────────────────────────────────

describe('TerminalClaudeAdapter', () => {
  describe('type & lifecycle', () => {
    it('type is terminal-claude', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })
      expect(adapter.type).toBe('terminal-claude')
      await adapter.stop()
    })

    it('isReady() true after init, false after stop', async () => {
      const adapter = new TerminalClaudeAdapter()
      expect(adapter.isReady()).toBe(false)
      await adapter.init({ type: 'terminal-claude' })
      expect(adapter.isReady()).toBe(true)
      await adapter.stop()
      expect(adapter.isReady()).toBe(false)
    })

    it('init spawns claude with stream-json flags', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })
      expect(mockSpawn).toHaveBeenCalledWith(
        'claude',
        ['--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json'],
        expect.any(Object),
      )
      await adapter.stop()
    })

    it('init appends extraArgs to spawn args', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({
        type: 'terminal-claude',
        extraArgs: ['--dangerously-skip-permissions'],
      })
      const [, args] = mockSpawn.mock.calls[0]
      expect(args).toContain('--dangerously-skip-permissions')
      await adapter.stop()
    })

    it('init appends permissionMode flag', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude', permissionMode: 'bypassPermissions' })
      const [, args] = mockSpawn.mock.calls[0]
      expect(args).toContain('--permission-mode')
      expect(args).toContain('bypassPermissions')
      await adapter.stop()
    })

    it('stop kills the process', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })
      await adapter.stop()
      expect(proc.kill).toHaveBeenCalledWith('SIGTERM')
    })

    it('stop closes the readline interface', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })
      await adapter.stop()
      expect(rl.close).toHaveBeenCalled()
    })
  })

  describe('send()', () => {
    it('throws if called before init()', async () => {
      const adapter = new TerminalClaudeAdapter()
      const gen = adapter.send('hello', makeContext())
      await expect(gen.next()).rejects.toThrow(/not initialized/)
    })

    it('writes user message as stream-json to stdin', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('what is 2+2?', makeContext())
      setImmediate(() => emitLine(rl, resultSuccess()))

      await consumeAll(gen)

      expect(proc.stdin.write).toHaveBeenCalledOnce()
      const written = proc.stdin.write.mock.calls[0][0] as string
      const msg = JSON.parse(written.trim())
      expect(msg).toMatchObject({
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text: 'what is 2+2?' }] },
        parent_tool_use_id: null,
      })

      await adapter.stop()
    })

    it('yields text from assistant content blocks', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('hi', makeContext())
      setImmediate(() => {
        emitLine(rl, {
          type: 'assistant',
          message: { content: [{ type: 'text', text: 'Hello there!' }] },
        })
        emitLine(rl, resultSuccess('Hello there!'))
      })

      const chunks = await consumeAll(gen)
      expect(chunks).toEqual(['Hello there!'])
      await adapter.stop()
    })

    it('yields text from content_block_delta events', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('stream me', makeContext())
      setImmediate(() => {
        emitLine(rl, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'chunk1' } })
        emitLine(rl, { type: 'content_block_delta', delta: { type: 'text_delta', text: ' chunk2' } })
        emitLine(rl, resultSuccess())
      })

      const chunks = await consumeAll(gen)
      expect(chunks).toEqual(['chunk1', ' chunk2'])
      await adapter.stop()
    })

    it('ignores non-text content blocks in assistant message', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('tools', makeContext())
      setImmediate(() => {
        emitLine(rl, {
          type: 'assistant',
          message: { content: [{ type: 'tool_use', id: 'tu_1' }, { type: 'text', text: 'Done' }] },
        })
        emitLine(rl, resultSuccess())
      })

      const chunks = await consumeAll(gen)
      expect(chunks).toEqual(['Done'])
      await adapter.stop()
    })

    it('ignores non-JSON lines in stdout', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('hi', makeContext())
      setImmediate(() => {
        rl.emit('line', 'not json at all')
        emitLine(rl, { type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } })
        emitLine(rl, resultSuccess())
      })

      const chunks = await consumeAll(gen)
      expect(chunks).toEqual(['ok'])
      await adapter.stop()
    })

    it('throws on result error event', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('bad', makeContext())
      setImmediate(() => {
        emitLine(rl, { type: 'result', subtype: 'error', error: { message: 'API error' } })
      })

      await expect(consumeAll(gen)).rejects.toThrow(/claude error/)
      await adapter.stop()
    })

    it('throws on timeout', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude', timeout: 50 })

      const gen = adapter.send('slow', makeContext())
      // Never emit a result event — let it timeout
      await expect(consumeAll(gen)).rejects.toThrow(/timeout/)
      await adapter.stop()
    })

    it('handles multiple sequential send() calls on same process', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      // First turn
      const gen1 = adapter.send('turn1', makeContext())
      setImmediate(() => {
        emitLine(rl, { type: 'assistant', message: { content: [{ type: 'text', text: 'A' }] } })
        emitLine(rl, resultSuccess())
      })
      expect(await consumeAll(gen1)).toEqual(['A'])

      // Second turn — same process, same rl
      const gen2 = adapter.send('turn2', makeContext())
      setImmediate(() => {
        emitLine(rl, { type: 'assistant', message: { content: [{ type: 'text', text: 'B' }] } })
        emitLine(rl, resultSuccess())
      })
      expect(await consumeAll(gen2)).toEqual(['B'])

      // spawn called once only
      expect(mockSpawn).toHaveBeenCalledOnce()
      await adapter.stop()
    })

    it('skips system and unknown event types', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })

      const gen = adapter.send('hi', makeContext())
      setImmediate(() => {
        emitLine(rl, { type: 'system', subtype: 'init', session_id: 'xyz' })
        emitLine(rl, { type: 'unknown_future_event', data: 42 })
        emitLine(rl, { type: 'assistant', message: { content: [{ type: 'text', text: 'hi!' }] } })
        emitLine(rl, resultSuccess())
      })

      const chunks = await consumeAll(gen)
      expect(chunks).toEqual(['hi!'])
      await adapter.stop()
    })
  })

  describe('process lifecycle', () => {
    it('isReady() goes false when process exits unexpectedly', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })
      expect(adapter.isReady()).toBe(true)
      proc.emit('exit', 1, null)
      expect(adapter.isReady()).toBe(false)
    })

    it('isReady() goes false on process error', async () => {
      const adapter = new TerminalClaudeAdapter()
      await adapter.init({ type: 'terminal-claude' })
      proc.emit('error', new Error('ENOENT'))
      expect(adapter.isReady()).toBe(false)
    })
  })
})

// ── helper ─────────────────────────────────────────────────────────────────

async function consumeAll(gen: AsyncGenerator<string>): Promise<string[]> {
  const chunks: string[] = []
  for await (const c of gen) chunks.push(c)
  return chunks
}
