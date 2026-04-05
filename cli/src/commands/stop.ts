import { Command } from 'commander'
import { readFileSync, unlinkSync, existsSync } from 'node:fs'
import { readConfig } from '../config.js'
import { getFormatter } from '../formatter.js'
import { agentPidFile } from './start.js'

export function createStopCommand(): Command {
  return new Command('stop')
    .description('Stop agent for current folder')
    .action((options) => {
      const formatter = getFormatter(options)
      try {
        const config = readConfig(process.cwd())
        const file = agentPidFile(config.agentId)

        if (!existsSync(file)) {
          formatter.error('E002', `Agent '${config.name}' is not running`, 'Run: claude-agent start')
          process.exit(1)
        }

        const pid = parseInt(readFileSync(file, 'utf8').trim(), 10)
        if (isNaN(pid)) {
          formatter.error('E002', 'Invalid PID file', `Remove ${file} manually and restart`)
          process.exit(1)
        }

        try {
          process.kill(pid, 'SIGTERM')
          formatter.success(`Agent '${config.name}' stopped (PID ${pid})`)
        } catch (killErr) {
          if ((killErr as NodeJS.ErrnoException).code === 'ESRCH') {
            formatter.success('Agent was not running (cleaned up stale PID)')
          } else {
            throw killErr
          }
        }

        unlinkSync(file)
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        formatter.error('E999', msg, 'Check if agent is running')
        process.exit(1)
      }
    })
}
