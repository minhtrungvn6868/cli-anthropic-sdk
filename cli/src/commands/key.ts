import { Command } from 'commander'
import { writeFileSync, unlinkSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { generateApiKey, hashApiKey } from '@cli-anthropic/shared/auth/api-key'
import { readConfig, writeConfig, configExists, generateAgentId, generateAgentSecret } from '../config.js'
import { getFormatter } from '../formatter.js'

export function agentKeyFile(agentId: string): string {
  return join(homedir(), '.a-team', 'agents', `${agentId}.key`)
}

export function createKeyCommand(): Command {
  const key = new Command('key').description('Manage API keys for this agent')

  key
    .command('gen')
    .description('Generate a new API key and save its hash to config')
    .option('--force', 'Overwrite existing key without prompting')
    .action((options) => {
      const formatter = getFormatter(options)
      try {
        let config = configExists(process.cwd())
          ? readConfig(process.cwd())
          : (() => {
              const defaultConfig = {
                agentId: generateAgentId(),
                agentSecret: generateAgentSecret(),
                name: 'claude-agent',
                role: 'assistant',
                adapter: { type: 'terminal-claude' as const },
                hub: 'http://localhost:3100',
              }
              writeConfig(process.cwd(), defaultConfig as ReturnType<typeof readConfig>)
              formatter.info('Config initialized at .a-team/config.json')
              return defaultConfig as ReturnType<typeof readConfig>
            })()

        if (config.apiKeyHash && !options.force) {
          formatter.error(
            'E003',
            'An API key already exists for this agent',
            'Use --force to regenerate',
          )
          process.exit(1)
        }

        const apiKey = generateApiKey()
        const apiKeyHash = hashApiKey(apiKey)

        // Save hash to project config, plain key to user-level keyfile (0600)
        writeConfig(process.cwd(), { ...config, apiKeyHash })
        const dir = join(homedir(), '.a-team', 'agents')
        mkdirSync(dir, { recursive: true })
        writeFileSync(agentKeyFile(config.agentId), apiKey, { mode: 0o600 })

        formatter.success('API key generated:')
        console.log('')
        console.log(`  ANTHROPIC_API_KEY=${apiKey}`)
        console.log('')
        formatter.info('Key stored in ~/.a-team/agents/<id>.key (run `start` to see env vars)')
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        formatter.error('E999', msg, 'Run claude-agent init first')
        process.exit(1)
      }
    })

  key
    .command('revoke')
    .description('Revoke current API key (removes hash from config)')
    .action((options) => {
      const formatter = getFormatter(options)
      try {
        const config = readConfig(process.cwd())

        if (!config.apiKeyHash) {
          formatter.info('No API key to revoke')
          return
        }

        const { apiKeyHash: _, ...rest } = config as typeof config & { apiKeyHash?: string }
        writeConfig(process.cwd(), rest as typeof config)
        const kf = agentKeyFile(config.agentId)
        if (existsSync(kf)) unlinkSync(kf)
        formatter.success('API key revoked — agent will reject all requests until a new key is generated')
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        formatter.error('E999', msg, 'Run claude-agent init first')
        process.exit(1)
      }
    })

  return key
}
