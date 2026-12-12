// Image uploads are limited to JPEG, PNG and WebP. SVG is excluded: served
// same-origin, it could carry scripts into the site's origin.
export function detectImage(bytes: Uint8Array) {
  const marker = (from: number, text: string) => [...text].every((char, index) => bytes[from + index] === char.charCodeAt(0))
  if (bytes.length >= 12) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { ext: 'jpg', contentType: 'image/jpeg' }
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && marker(4, '\r\n\x1a\n')) {
      return { ext: 'png', contentType: 'image/png' }
    }
    if (marker(0, 'RIFF') && marker(8, 'WEBP')) {
      return { ext: 'webp', contentType: 'image/webp' }
    }
  }
}
