import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ArtistProfile, PublishedTrack, PublicSiteSettings } from '@dtp-mix/shared'
import { catalog } from '../api/catalog'

export const useCatalog = defineStore('catalog', () => {
  const profile = ref<ArtistProfile>()
  const settings = ref<PublicSiteSettings>()
  const tracks = ref<PublishedTrack[]>([])
  const profileError = ref(false)
  const tracksError = ref(false)
  const loadingTracks = ref(true)

  async function loadProfile() {
    profileError.value = false
    try {
      profile.value = await catalog.profile()
    } catch {
      profileError.value = true
    }
  }

  async function loadTracks() {
    loadingTracks.value = true
    tracksError.value = false
    try {
      tracks.value = await catalog.tracks()
    } catch {
      tracksError.value = true
    } finally {
      loadingTracks.value = false
    }
  }

  async function loadSettings() {
    try {
      settings.value = await catalog.settings()
    } catch {
      // The default title and appearance remain usable.
    }
  }

  return { profile, settings, tracks, profileError, tracksError, loadingTracks, loadProfile, loadTracks, loadSettings }
})
