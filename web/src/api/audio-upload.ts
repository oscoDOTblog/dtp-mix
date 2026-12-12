import { maxImageBytes } from '@dtp-mix/shared'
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

export function sendFile(
  target: UploadGrant['target'], file: File, contentType: string, signal: AbortSignal, onProgress: (percent: number) => void,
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
      xhr.setRequestHeader('Content-Type', contentType)
      xhr.send(file)
    }
  })
}

export function validateImageFile(file: File) {
  const types = ['image/jpeg', 'image/png', 'image/webp']
  const extensions = ['jpg', 'jpeg', 'png', 'webp']
  const name = file.name.toLowerCase()
  if (!types.includes(file.type) && !extensions.some((ext) => name.endsWith(`.${ext}`))) {
    return 'Images must be JPEG, PNG, or WebP.'
  }
  if (file.size < 12 || file.size > maxImageBytes) return 'Choose an image up to 10 MB.'
}

export function imageContentType(file: File) {
  if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return file.type
  const name = file.name.toLowerCase()
  return name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg'
}
