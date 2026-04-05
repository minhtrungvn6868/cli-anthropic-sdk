import { SignJWT, jwtVerify, generateKeyPair as joseGenerateKeyPair, type KeyLike } from 'jose'

export interface KeyPair {
  publicKey: KeyLike
  privateKey: KeyLike
}

export async function generateKeyPair(): Promise<KeyPair> {
  const { publicKey, privateKey } = await joseGenerateKeyPair('ES256')
  return { publicKey, privateKey }
}

export async function signAccessToken(
  payload: Record<string, unknown>,
  privateKey: KeyLike,
): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'ES256' })
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(privateKey)
}

export async function signRefreshToken(
  payload: Record<string, unknown>,
  privateKey: KeyLike,
): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'ES256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(privateKey)
}

export async function verifyToken(
  token: string,
  publicKey: KeyLike,
): Promise<Record<string, unknown>> {
  const { payload } = await jwtVerify(token, publicKey)
  return payload as Record<string, unknown>
}
