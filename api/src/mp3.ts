import type { MediaStore, StoredAudio } from './media.js'

const ratesMpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const ratesMpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]

function frame(bytes: Uint8Array, offset: number) {
  if (offset + 4 > bytes.length || bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0) return
  const version = (bytes[offset + 1] >> 3) & 3
  const layer = (bytes[offset + 1] >> 1) & 3
  const rateCode = (bytes[offset + 2] >> 2) & 3
  if (version === 1 || layer !== 1 || rateCode === 3) return
  const bitrate = (version === 3 ? ratesMpeg1 : ratesMpeg2)[bytes[offset + 2] >> 4] * 1000
  if (!bitrate) return
  const sampleRate = [44100, 48000, 32000][rateCode] / (version === 3 ? 1 : version === 2 ? 2 : 4)
  const length = Math.floor((version === 3 ? 144 : 72) * bitrate / sampleRate) + ((bytes[offset + 2] >> 1) & 1)
  const mono = (bytes[offset + 3] >> 6) === 3
  const crcBytes = bytes[offset + 1] & 1 ? 0 : 2
  const sideInfoBytes = version === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17)
  return { length, sampleRate, bitrate, version, xingOffset: 4 + crcBytes + sideInfoBytes }
}

function frameCount(bytes: Uint8Array, start: number, info: NonNullable<ReturnType<typeof frame>>) {
  const end = start + info.length
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const xing = start + info.xingOffset
  if (xing + 12 <= end) {
    const name = view.getUint32(xing)
    if ((name === 0x58696e67 || name === 0x496e666f) && (view.getUint32(xing + 4) & 1)) return view.getUint32(xing + 8)
  }
  const vbri = start + 36
  if (vbri + 18 <= end && view.getUint32(vbri) === 0x56425249) return view.getUint32(vbri + 14)
}

// Read only bounded ranges, skipping the ID3v2 tag (which can contain a large cover image).
export async function inspectMp3(store: MediaStore, key: string, object: StoredAudio) {
  const header = await store.read(key, object.version, 0, 10)
  let offset = 0
  if (header.length === 10 && header[0] === 73 && header[1] === 68 && header[2] === 51) {
    const tagSize = header.slice(6, 10)
    if (tagSize.some((byte) => byte > 127)) return
    offset = 10 + tagSize.reduce((size, byte) => size * 128 + byte, 0)
    if (header[3] === 4 && (header[5] & 0x10)) offset += 10
  }
  if (offset >= object.size) return
  const bytes = await store.read(key, object.version, offset, Math.min(32_768, object.size - offset))
  for (let i = 0; i < bytes.length - 4; i++) {
    const first = frame(bytes, i)
    if (!first) continue
    const second = frame(bytes, i + first.length)
    if (!second || first.version !== second.version || first.sampleRate !== second.sampleRate) continue
    const third = frame(bytes, i + first.length + second.length)
    if (!third || first.version !== third.version || first.sampleRate !== third.sampleRate) continue
    if (i + first.length + second.length + third.length > bytes.length) continue
    const average = Math.round((first.bitrate + second.bitrate + third.bitrate) / 3)
    const audioBytes = object.size - offset - i
    const frames = frameCount(bytes, i, first)
    const duration = frames ? frames * (first.version === 3 ? 1152 : 576) / first.sampleRate : undefined
    const bitrate = duration ? Math.round(audioBytes * 8 / duration) : average
    return { bitrate, duration, estimatedDuration: audioBytes * 8 / average }
  }
}
