import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import * as fs from 'node:fs'
import * as path from 'node:path'
import * as os from 'node:os'
import { verifyApiKey } from '@cli-anthropic/shared/auth/api-key'
import { createKeyCommand } from '../../src/commands/key.js'

vi.mock('../../src/config.js', () => ({
  readConfig: vi.fn(),
  writeConfig: vi.fn(),
}))

const mockConfig = {
  agentId: '11111111-1111-1111-1111-111111111111',
  agentSecret: 'a'.repeat(64),
  name: 'TestAgent',
  role: 'assistant',
  adapter: { type: 'terminal-claude', config: {} },
  hub: 'http://localhost:3100',
}

describe('key gen', () => {
  beforeEach(async () => {
    const { readConfig, writeConfig } = await import('../../src/config.js')
    vi.mocked(readConfig).mockReturnValue(mockConfig as any)
    vi.mocked(writeConfig).mockImplementation(() => {})
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('generates a key starting with atk_', async () => {
    const output: string[] = []
    const origLog = console.log
    console.log = (...args) => output.push(args.join(' '))

    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'gen'])

    console.log = origLog
    const keyLine = output.find(l => l.includes('ANTHROPIC_API_KEY='))
    expect(keyLine).toBeDefined()
    expect(keyLine).toMatch(/ANTHROPIC_API_KEY=atk_[0-9a-f]{64}/)
  })

  it('saves apiKeyHash to config on gen', async () => {
    const { writeConfig } = await import('../../src/config.js')
    const writeSpy = vi.mocked(writeConfig)
    console.log = () => {} // silence output

    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'gen'])

    expect(writeSpy).toHaveBeenCalledOnce()
    const savedConfig = writeSpy.mock.calls[0][1] as any
    expect(savedConfig.apiKeyHash).toBeDefined()
    expect(savedConfig.apiKeyHash).toHaveLength(64) // sha256 hex
  })

  it('the saved hash verifies against the printed key', async () => {
    const { writeConfig } = await import('../../src/config.js')
    const writeSpy = vi.mocked(writeConfig)
    const output: string[] = []
    const origLog = console.log
    console.log = (...args) => output.push(args.join(' '))

    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'gen'])
    console.log = origLog

    const keyLine = output.find(l => l.includes('ANTHROPIC_API_KEY='))!
    const key = keyLine.split('ANTHROPIC_API_KEY=')[1]!.trim()
    const savedConfig = writeSpy.mock.calls[0][1] as any
    expect(verifyApiKey(key, savedConfig.apiKeyHash)).toBe(true)
  })

  it('exits with code 1 if key already exists and --force not passed', async () => {
    const { readConfig } = await import('../../src/config.js')
    vi.mocked(readConfig).mockReturnValue({ ...mockConfig, apiKeyHash: 'a'.repeat(64) } as any)

    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any)
    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'gen'])

    expect(exitSpy).toHaveBeenCalledWith(1)
    exitSpy.mockRestore()
  })

  it('overwrites when --force is passed', async () => {
    const { readConfig, writeConfig } = await import('../../src/config.js')
    vi.mocked(readConfig).mockReturnValue({ ...mockConfig, apiKeyHash: 'a'.repeat(64) } as any)
    vi.mocked(writeConfig).mockImplementation(() => {})
    console.log = () => {}

    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'gen', '--force'])

    expect(vi.mocked(writeConfig)).toHaveBeenCalledOnce()
  })
})

describe('key revoke', () => {
  afterEach(() => vi.clearAllMocks())

  it('removes apiKeyHash from config', async () => {
    const { readConfig, writeConfig } = await import('../../src/config.js')
    vi.mocked(readConfig).mockReturnValue({ ...mockConfig, apiKeyHash: 'a'.repeat(64) } as any)
    vi.mocked(writeConfig).mockImplementation(() => {})

    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'revoke'])

    const saved = vi.mocked(writeConfig).mock.calls[0][1] as any
    expect(saved.apiKeyHash).toBeUndefined()
  })

  it('is a no-op when no key exists', async () => {
    const { readConfig, writeConfig } = await import('../../src/config.js')
    vi.mocked(readConfig).mockReturnValue(mockConfig as any)
    vi.mocked(writeConfig).mockImplementation(() => {})

    const cmd = createKeyCommand()
    await cmd.parseAsync(['node', 'key', 'revoke'])

    expect(vi.mocked(writeConfig)).not.toHaveBeenCalled()
  })
})
