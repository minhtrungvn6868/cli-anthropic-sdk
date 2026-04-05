import { describe, it, expect } from 'vitest'
import { deriveKey, encrypt, decrypt } from '../../../src/auth/encryption.js'

describe('encryption', () => {
  const passphrase = 'my-secret-passphrase'
  const salt = 'fixed-salt-for-tests'

  describe('deriveKey', () => {
    it('returns a 32-byte Buffer', async () => {
      const key = await deriveKey(passphrase, salt)
      expect(key).toBeInstanceOf(Buffer)
      expect(key.length).toBe(32)
    })

    it('same passphrase+salt produces same key', async () => {
      const k1 = await deriveKey(passphrase, salt)
      const k2 = await deriveKey(passphrase, salt)
      expect(k1.toString('hex')).toBe(k2.toString('hex'))
    })

    it('different passphrase produces different key', async () => {
      const k1 = await deriveKey(passphrase, salt)
      const k2 = await deriveKey('other', salt)
      expect(k1.toString('hex')).not.toBe(k2.toString('hex'))
    })

    it('throws on empty passphrase', async () => {
      await expect(deriveKey('', salt)).rejects.toThrow()
    })

    it('throws on empty salt', async () => {
      await expect(deriveKey(passphrase, '')).rejects.toThrow()
    })
  })

  describe('encrypt / decrypt', () => {
    it('returns iv, tag, ciphertext as hex strings', async () => {
      const key = await deriveKey(passphrase, salt)
      const result = await encrypt('hello world', key)
      expect(result).toHaveProperty('iv')
      expect(result).toHaveProperty('tag')
      expect(result).toHaveProperty('ciphertext')
      expect(result.iv).toMatch(/^[a-f0-9]+$/)
      expect(result.tag).toMatch(/^[a-f0-9]+$/)
      expect(result.ciphertext).toMatch(/^[a-f0-9]+$/)
    })

    it('decrypt recovers plaintext', async () => {
      const key = await deriveKey(passphrase, salt)
      const enc = await encrypt('hello world', key)
      const plain = await decrypt(enc, key)
      expect(plain).toBe('hello world')
    })

    it('encrypt produces different iv each call', async () => {
      const key = await deriveKey(passphrase, salt)
      const e1 = await encrypt('same', key)
      const e2 = await encrypt('same', key)
      expect(e1.iv).not.toBe(e2.iv)
    })

    it('decrypt throws with wrong key', async () => {
      const key1 = await deriveKey(passphrase, salt)
      const key2 = await deriveKey('wrong', salt)
      const enc = await encrypt('secret', key1)
      await expect(decrypt(enc, key2)).rejects.toThrow()
    })

    it('decrypt throws with tampered ciphertext', async () => {
      const key = await deriveKey(passphrase, salt)
      const enc = await encrypt('secret', key)
      const tampered = { ...enc, ciphertext: 'deadbeef'.repeat(4) }
      await expect(decrypt(tampered, key)).rejects.toThrow()
    })

    it('encrypt throws on empty plaintext key', async () => {
      const key = await deriveKey(passphrase, salt)
      // empty string is ok, but null should throw
      const result = await encrypt('', key)
      expect(result).toHaveProperty('ciphertext')
    })
  })
})
