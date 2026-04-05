import bcrypt from 'bcrypt'

const ROUNDS = 12

export async function hashPassword(password: string): Promise<string> {
  if (!password) throw new Error('Password must not be empty')
  return bcrypt.hash(password, ROUNDS)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!password) throw new Error('Password must not be empty')
  if (!hash) throw new Error('Hash must not be empty')
  return bcrypt.compare(password, hash)
}
