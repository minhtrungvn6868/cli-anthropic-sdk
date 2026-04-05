import { describe, it, expect } from 'vitest'
import { hashPassword, verifyPassword } from '../../../src/auth/password.js'

describe('password', () => {
  describe('hashPassword', () => {
    it('returns a bcrypt hash string', async () => {
      const hash = await hashPassword('correct-horse')
      expect(hash).toMatch(/^\$2[ab]\$/)
    })

    it('uses 12 rounds', async () => {
      const hash = await hashPassword('correct-horse')
      expect(hash.startsWith('$2b$12$')).toBe(true)
    })

    it('same password produces different hashes (salted)', async () => {
      const h1 = await hashPassword('pass')
      const h2 = await hashPassword('pass')
      expect(h1).not.toBe(h2)
    })

    it('throws on empty string', async () => {
      await expect(hashPassword('')).rejects.toThrow()
    })
  })

  describe('verifyPassword', () => {
    it('returns true for correct password', async () => {
      const hash = await hashPassword('secret')
      expect(await verifyPassword('secret', hash)).toBe(true)
    })

    it('returns false for wrong password', async () => {
      const hash = await hashPassword('secret')
      expect(await verifyPassword('wrong', hash)).toBe(false)
    })

    it('throws on empty password', async () => {
      const hash = await hashPassword('secret')
      await expect(verifyPassword('', hash)).rejects.toThrow()
    })

    it('throws on empty hash', async () => {
      await expect(verifyPassword('secret', '')).rejects.toThrow()
    })
  })
})
