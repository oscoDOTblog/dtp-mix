import { detectImage } from './images.js'
import type { MediaStore, StoredAudio } from './media.js'

const maxArtworkBytes = 10_000_000
const maxTagBytes = 24_000_000
const chunkBytes = 1 << 18

function synchsafe(bytes: Uint8Array, offset: number) {
  return ((bytes[offset] & 0x7f) << 21) | ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) | (bytes[offset + 3] & 0x7f)
}

function ascii(bytes: Uint8Array) {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return text
}

// Sequential bounded reader over storage ranges; keeps one small buffer window.
async function createReader(media: MediaStore, key: string, object: StoredAudio) {
  let position = 0
  let buffer = new Uint8Array(0)
  return {
    async take(count: number): Promise<Uint8Array | undefined> {
      while (buffer.length < count && position < object.size) {
        const want = Math.min(Math.max(count - buffer.length, chunkBytes), object.size - position)
        const bytes = await media.read(key, object.version, position, want)
        if (!bytes.length) break
        position += bytes.length
        const merged = new Uint8Array(buffer.length + bytes.length)
        merged.set(buffer)
        merged.set(bytes, buffer.length)
        buffer = merged
      }
      const result = buffer.slice(0, Math.min(count, buffer.length))
      buffer = buffer.subarray(result.length)
      return result.length ? result : undefined
    },
  }
}

/**
 * Extracts embedded ID3v2 cover art (APIC/PIC) from an MP3 so uploads without
 * explicit artwork still get an image. Reads are bounded: only the ID3 tag is
 * scanned, never the audio frames that follow it.
 */
export async function extractEmbeddedArt(media: MediaStore, key: string, object: StoredAudio) {
  const reader = await createReader(media, key, object)
  const header = await reader.take(10)
  if (!header || header[0] !== 0x49 || header[1] !== 0x44 || header[2] !== 0x33) return
  const major = header[3]
  if (major < 2 || major > 4) return
  const flags = header[5]
  if (flags & 0x80) return // global unsynchronisation needs byte de-sync; skip
  const tagSize = synchsafe(header, 6)
  if (!tagSize || tagSize > maxTagBytes) return
  const tagEnd = 10 + tagSize
  let offset = 10
  if (flags & 0x40) { // extended header
    const extended = await reader.take(4)
    if (!extended) return
    offset += major === 4 ? synchsafe(extended, 0) : (extended[0] << 24 | extended[1] << 16 | extended[2] << 8 | extended[3])
    if (offset >= tagEnd) return
  }

  const headerSize = major === 2 ? 6 : 10
  while (offset + headerSize <= tagEnd) {
    const frameHeader = await reader.take(headerSize)
    if (!frameHeader) return
    const idLength = major === 2 ? 3 : 4
    const id = ascii(frameHeader.subarray(0, idLength))
    if (!/^[A-Z0-9]+$/.test(id)) return // padding or corruption; stop scanning
    const sizeOffset = idLength
    const frameSize = major === 4
      ? synchsafe(frameHeader, sizeOffset)
      : major === 2
        ? (frameHeader[sizeOffset] << 16 | frameHeader[sizeOffset + 1] << 8 | frameHeader[sizeOffset + 2])
        : (frameHeader[sizeOffset] << 24 | frameHeader[sizeOffset + 1] << 16 | frameHeader[sizeOffset + 2] << 8 | frameHeader[sizeOffset + 3])
    const frameFlags = major === 2 ? 0 : (frameHeader[8] << 8) | frameHeader[9]
    offset += headerSize
    if (offset + frameSize > tagEnd) return

    const isPicture = id === 'APIC' || id === 'PIC'
    // Skip frames stored with transformations we cannot decode inline.
    const unreadable = major === 3 ? (frameFlags & 0x00e0) : major === 4 ? (frameFlags & 0x004f) : false
    if (!isPicture || unreadable) {
      offset += frameSize
      continue
    }

    const frame = await reader.take(frameSize)
    if (!frame) return
    const picture = parsePicture(major, id === 'APIC', frame)
    if (picture) {
      const image = detectImage(picture.bytes)
      if (image) return { ext: image.ext, contentType: image.contentType, bytes: picture.bytes }
    }
    return
  }
}

function parsePicture(major: number, isApic: boolean, frame: Uint8Array) {
  let index = 0
  const encoding = frame[index++]
  let mime: string
  if (isApic) {
    let end = index
    while (end < frame.length && frame[end] !== 0) end++
    if (end >= frame.length) return
    mime = ascii(frame.subarray(index, end)).toLowerCase()
    index = end + 1
  } else {
    const format = ascii(frame.subarray(index, index + 3))
    index += 3
    mime = format === 'PNG' ? 'image/png' : format === 'JPG' ? 'image/jpeg' : `image/${format.toLowerCase()}`
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return
  index += 1 // picture type
  // Description terminator: UTF-16 encodings end on an aligned double null.
  if (encoding === 1 || encoding === 2) {
    while (index + 1 < frame.length && !(frame[index] === 0 && frame[index + 1] === 0)) index += 2
    index += 2
  } else {
    while (index < frame.length && frame[index] !== 0) index++
    index += 1
  }
  const bytes = frame.subarray(index)
  if (bytes.length < 12 || bytes.length > maxArtworkBytes) return
  return { bytes }
}
