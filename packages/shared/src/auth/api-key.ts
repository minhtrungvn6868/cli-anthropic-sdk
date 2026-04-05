import { createHash, randomBytes } from 'node:crypto'

export function generateApiKey(): string {
  return `sk-ant-${randomBytes(32).toString('hex')}`
}

export function hashApiKey(key: string): string {
  if (!key) throw new Error('API key must not be empty')
  return createHash('sha256').update(key).digest('hex')
}

export function verifyApiKey(key: string, hash: string): boolean {
  if (!key) return false
  return hashApiKey(key) === hash
}
