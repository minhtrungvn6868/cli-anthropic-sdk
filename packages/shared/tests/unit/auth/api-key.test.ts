import { describe, it, expect } from 'vitest'
import { generateApiKey, hashApiKey, verifyApiKey } from '../../../src/auth/api-key.js'

describe('api-key', () => {
  describe('generateApiKey', () => {
    it('returns a string with prefix', () => {
      const key = generateApiKey()
      expect(key).toMatch(/^atk_/)
    })

    it('generates unique keys', () => {
      const keys = new Set(Array.from({ length: 20 }, () => generateApiKey()))
      expect(keys.size).toBe(20)
    })

    it('key is at least 40 chars', () => {
      expect(generateApiKey().length).toBeGreaterThanOrEqual(40)
    })
  })

  describe('hashApiKey', () => {
    it('returns 64-char hex string (SHA-256)', () => {
      const hash = hashApiKey('atk_somekey')
      expect(hash).toMatch(/^[a-f0-9]{64}$/)
    })

    it('same key same hash', () => {
      expect(hashApiKey('atk_x')).toBe(hashApiKey('atk_x'))
    })

    it('different keys different hashes', () => {
      expect(hashApiKey('atk_a')).not.toBe(hashApiKey('atk_b'))
    })

    it('throws on empty string', () => {
      expect(() => hashApiKey('')).toThrow()
    })
  })

  describe('verifyApiKey', () => {
    it('returns true when key matches hash', () => {
      const key = generateApiKey()
      const hash = hashApiKey(key)
      expect(verifyApiKey(key, hash)).toBe(true)
    })

    it('returns false when key does not match hash', () => {
      const key = generateApiKey()
      const hash = hashApiKey(key)
      expect(verifyApiKey('atk_wrong', hash)).toBe(false)
    })

    it('returns false on empty key', () => {
      const hash = hashApiKey('atk_x')
      expect(verifyApiKey('', hash)).toBe(false)
    })
  })
})
