import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import { createStopCommand } from '../../src/commands/stop.js'

vi.mock('../../src/config.js', () => ({
  readConfig: vi.fn(),
}))

vi.mock('../../src/commands/start.js', () => ({
  agentPidFile: vi.fn().mockReturnValue('/tmp/test-agent.pid'),
}))

const mockConfig = {
  agentId: '11111111-1111-1111-1111-111111111111',
  agentSecret: 'a'.repeat(64),
  name: 'TestAgent',
  role: 'assistant',
  adapter: { type: 'terminal-claude' },
  hub: 'http://localhost:3100',
}

describe('stop command', () => {
  beforeEach(async () => {
    const { readConfig } = await import('../../src/config.js')
    vi.mocked(readConfig).mockReturnValue(mockConfig as any)
  })

  afterEach(() => {
    vi.clearAllMocks()
    try { fs.unlinkSync('/tmp/test-agent.pid') } catch { /* ignore */ }
  })

  it('exits with code 1 when PID file does not exist', async () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any)
    const cmd = createStopCommand()
    await cmd.parseAsync(['node', 'stop'])
    expect(exitSpy).toHaveBeenCalledWith(1)
    exitSpy.mockRestore()
  })

  it('sends SIGTERM to the PID and removes the file', async () => {
    const fakePid = 99999
    fs.writeFileSync('/tmp/test-agent.pid', String(fakePid))

    const killSpy = vi.spyOn(process, 'kill').mockImplementation((() => {}) as any)
    const cmd = createStopCommand()
    await cmd.parseAsync(['node', 'stop'])

    expect(killSpy).toHaveBeenCalledWith(fakePid, 'SIGTERM')
    expect(fs.existsSync('/tmp/test-agent.pid')).toBe(false)
    killSpy.mockRestore()
  })

  it('cleans up stale PID file when process does not exist (ESRCH)', async () => {
    fs.writeFileSync('/tmp/test-agent.pid', '1234')

    const killSpy = vi.spyOn(process, 'kill').mockImplementation((() => {
      const err: NodeJS.ErrnoException = new Error('No such process')
      err.code = 'ESRCH'
      throw err
    }) as any)

    const cmd = createStopCommand()
    await cmd.parseAsync(['node', 'stop'])

    expect(fs.existsSync('/tmp/test-agent.pid')).toBe(false)
    killSpy.mockRestore()
  })
})
