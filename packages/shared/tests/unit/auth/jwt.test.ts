import { describe, it, expect, beforeAll } from 'vitest'
import {
  generateKeyPair,
  signAccessToken,
  signRefreshToken,
  verifyToken,
} from '../../../src/auth/jwt.js'

describe('jwt', () => {
  let publicKey: CryptoKey
  let privateKey: CryptoKey

  beforeAll(async () => {
    const kp = await generateKeyPair()
    publicKey = kp.publicKey
    privateKey = kp.privateKey
  })

  describe('generateKeyPair', () => {
    it('returns publicKey and privateKey', async () => {
      const kp = await generateKeyPair()
      expect(kp.publicKey).toBeDefined()
      expect(kp.privateKey).toBeDefined()
    })
  })

  describe('signAccessToken', () => {
    it('returns a JWT string', async () => {
      const token = await signAccessToken({ sub: 'user1', role: 'admin' }, privateKey)
      expect(typeof token).toBe('string')
      expect(token.split('.')).toHaveLength(3)
    })

    it('payload is verifiable', async () => {
      const token = await signAccessToken({ sub: 'user1', role: 'member' }, privateKey)
      const payload = await verifyToken(token, publicKey)
      expect(payload.sub).toBe('user1')
      expect(payload['role']).toBe('member')
    })

    it('expires in 15 minutes', async () => {
      const token = await signAccessToken({ sub: 'u' }, privateKey)
      const payload = await verifyToken(token, publicKey)
      const exp = payload.exp as number
      const iat = payload.iat as number
      expect(exp - iat).toBe(15 * 60)
    })
  })

  describe('signRefreshToken', () => {
    it('returns a JWT string', async () => {
      const token = await signRefreshToken({ sub: 'user1' }, privateKey)
      expect(typeof token).toBe('string')
    })

    it('expires in 7 days', async () => {
      const token = await signRefreshToken({ sub: 'u' }, privateKey)
      const payload = await verifyToken(token, publicKey)
      const exp = payload.exp as number
      const iat = payload.iat as number
      expect(exp - iat).toBe(7 * 24 * 60 * 60)
    })
  })

  describe('verifyToken', () => {
    it('throws on invalid token', async () => {
      await expect(verifyToken('bad.token.here', publicKey)).rejects.toThrow()
    })

    it('throws on tampered token', async () => {
      const token = await signAccessToken({ sub: 'u' }, privateKey)
      const parts = token.split('.')
      parts[1] = Buffer.from(JSON.stringify({ sub: 'hacker' })).toString('base64url')
      await expect(verifyToken(parts.join('.'), publicKey)).rejects.toThrow()
    })

    it('throws on empty string', async () => {
      await expect(verifyToken('', publicKey)).rejects.toThrow()
    })
  })
})
