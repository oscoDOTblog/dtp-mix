import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Tiny JSON snapshot file for the local dev API. Writes are synchronous and
 * atomic (temp file + rename) so a restart from `node --watch` never sees a
 * half-written snapshot. `undefined` file means "memory only" (used by tests).
 */
export function jsonSnapshot<T>(file: string | undefined, fallback: T) {
  let initial = fallback
  if (file) {
    try {
      initial = JSON.parse(readFileSync(file, 'utf8')) as T
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error(`Ignoring unreadable local data file ${file}`, error)
      }
    }
  }
  return {
    initial,
    save(value: T) {
      if (!file) return
      mkdirSync(dirname(file), { recursive: true })
      const temporary = `${file}.tmp`
      writeFileSync(temporary, JSON.stringify(value))
      renameSync(temporary, file)
    },
  }
}
