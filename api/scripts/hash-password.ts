import { hashPassword } from '../src/password.js'

let password = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) password += chunk
password = password.replace(/\r?\n$/, '')

if (password.length < 12 || password.length > 256) {
  console.error('Provide a password of 12–256 characters on standard input.')
  process.exitCode = 1
} else {
  console.log(await hashPassword(password))
}
