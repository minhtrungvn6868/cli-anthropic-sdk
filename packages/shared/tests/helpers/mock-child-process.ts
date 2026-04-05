import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'

export interface MockProcess extends EventEmitter {
  stdin: { write: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> }
  stdout: EventEmitter
  stderr: EventEmitter
  pid: number
  killed: boolean
  kill: ReturnType<typeof vi.fn>
}

export function makeMockProcess(): MockProcess {
  const proc = new EventEmitter() as MockProcess
  proc.stdin = { write: vi.fn(), end: vi.fn() }
  proc.stdout = new EventEmitter()
  proc.stderr = new EventEmitter()
  proc.pid = 12345
  proc.killed = false
  proc.kill = vi.fn(() => {
    proc.killed = true
    proc.emit('close', null, 'SIGTERM')
  })
  return proc
}
