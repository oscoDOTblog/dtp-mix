import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const keyBytes = 64

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt, keyBytes) as Buffer
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`
}

export async function verifyPassword(password: string, encoded: string) {
  const parts = /^scrypt:([\da-f]{32}):([\da-f]{128})$/.exec(encoded)
  if (!parts) throw new Error('Invalid admin password hash format')
  const key = await derive(password, Buffer.from(parts[1], 'hex'), keyBytes) as Buffer
  return timingSafeEqual(key, Buffer.from(parts[2], 'hex'))
}
