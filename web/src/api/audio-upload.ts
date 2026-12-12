import type { UploadGrant } from '@dtp-mix/shared'
import { AdminRequestError } from './admin'

export function readAudioDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    const timer = window.setTimeout(() => done(), 3500)
    function done() {
      const duration = audio.duration
      window.clearTimeout(timer)
      audio.onloadedmetadata = audio.onerror = null
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(duration) && duration > 0 ? duration : undefined)
    }
    audio.onloadedmetadata = audio.onerror = done
    audio.preload = 'metadata'
    audio.src = url
  })
}

export function sendAudio(
  target: UploadGrant['target'], file: File, signal: AbortSignal, onProgress: (percent: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    if (signal.aborted) return reject(signal.reason)
    const abort = () => xhr.abort()
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.round(event.loaded / event.total * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new AdminRequestError('Storage rejected the upload. You can retry with a fresh upload link.', xhr.status))
    }
    xhr.onerror = () => reject(new Error('The connection to storage was interrupted. Retry the upload.'))
    xhr.onabort = () => reject(signal.reason)
    xhr.onloadend = () => signal.removeEventListener('abort', abort)
    signal.addEventListener('abort', abort, { once: true })
    xhr.open(target.method, target.url)
    if (target.method === 'POST') {
      const form = new FormData()
      for (const [key, value] of Object.entries(target.fields)) form.append(key, value)
      form.append('file', file)
      xhr.send(form)
    } else {
      xhr.setRequestHeader('Content-Type', 'audio/mpeg')
      xhr.send(file)
    }
  })
}
