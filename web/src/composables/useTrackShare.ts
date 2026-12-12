import { nextTick, ref, watch } from 'vue'
import type { PublishedTrack } from '@dtp-mix/shared'
import { useRouter } from 'vue-router'

export function useTrackShare(getTrack: () => PublishedTrack | undefined) {
  const router = useRouter()
  const sharingMessage = ref('')
  const manualLink = ref('')
  const linkInput = ref<HTMLInputElement>()

  function clearShare() {
    sharingMessage.value = ''
    manualLink.value = ''
  }

  watch(() => getTrack()?.slug, clearShare)

  async function shareTrack() {
    const track = getTrack()
    if (!track) return
    const { slug, title } = track
    const href = router.resolve({ name: 'track', params: { slug } }).href
    const url = new URL(href, location.href).href
    clearShare()
    if (navigator.share) {
      try {
        await navigator.share({ title, url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      if (getTrack()?.slug === slug) sharingMessage.value = 'Link copied'
    } catch {
      if (getTrack()?.slug !== slug) return
      manualLink.value = url
      await nextTick()
      linkInput.value?.focus()
      linkInput.value?.select()
    }
  }

  return { shareTrack, sharingMessage, manualLink, linkInput }
}
