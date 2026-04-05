import { pbkdf2, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { promisify } from 'node:util'

const pbkdf2Async = promisify(pbkdf2)
const ITERATIONS = 100_000
const KEY_LEN = 32
const DIGEST = 'sha256'

export interface EncryptedData {
  iv: string
  tag: string
  ciphertext: string
}

export async function deriveKey(passphrase: string, salt: string): Promise<Buffer> {
  if (!passphrase) throw new Error('Passphrase must not be empty')
  if (!salt) throw new Error('Salt must not be empty')
  return pbkdf2Async(passphrase, salt, ITERATIONS, KEY_LEN, DIGEST)
}

export async function encrypt(plaintext: string, key: Buffer): Promise<EncryptedData> {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return {
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: enc.toString('hex'),
  }
}

export async function decrypt(data: EncryptedData, key: Buffer): Promise<string> {
  const iv = Buffer.from(data.iv, 'hex')
  const tag = Buffer.from(data.tag, 'hex')
  const ciphertext = Buffer.from(data.ciphertext, 'hex')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const dec = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return dec.toString('utf8')
}
