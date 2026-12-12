import { MPEGDecoder } from 'mpg123-decoder'
import type { MediaStore, StoredAudio } from './media.js'

// Averages out to ~512 buckets so long mixes stay lightweight to fetch and draw.
const targetBuckets = 512
const frameSamples = 2048
const chunkBytes = 1 << 20

export async function waveformPeaks(media: MediaStore, key: string, object: StoredAudio) {
  const decoder = new MPEGDecoder()
  const peaks: number[] = []
  try {
    await decoder.ready
    let pending = 0
    let peak = 0
    let sampleRate = 44100
    const collect = (result: { channelData: Float32Array[]; samplesDecoded: number; sampleRate: number }) => {
      sampleRate = result.sampleRate
      for (let index = 0; index < result.samplesDecoded; index++) {
        let sample = 0
        for (const channel of result.channelData) {
          const value = Math.abs(channel[index])
          if (value > sample) sample = value
        }
        if (sample > peak) peak = sample
        if (++pending === frameSamples) {
          peaks.push(peak)
          pending = 0
          peak = 0
        }
      }
    }
    for (let offset = 0; offset < object.size;) {
      const bytes = await media.read(key, object.version, offset, Math.min(chunkBytes, object.size - offset))
      if (!bytes.length) break
      offset += bytes.length
      collect(decoder.decode(bytes))
    }
    if (!peaks.length || pending) peaks.push(peak)
    if (!peaks.length) return []
    let loudest = 0
    for (const value of peaks) if (value > loudest) loudest = value
    if (!loudest) loudest = 1
    const bucketSize = Math.max(1, Math.ceil(peaks.length / targetBuckets))
    const waveform: number[] = []
    for (let start = 0; start < peaks.length; start += bucketSize) {
      let bucketPeak = 0
      for (const value of peaks.slice(start, start + bucketSize)) if (value > bucketPeak) bucketPeak = value
      waveform.push(Math.round(bucketPeak / loudest * 1000) / 1000)
    }
    if (sampleRate <= 0) return []
    return waveform
  } finally {
    decoder.free()
  }
}
