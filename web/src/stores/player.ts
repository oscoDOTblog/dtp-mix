import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { PlayableTrack } from '@dtp-mix/shared'
import { formatArtist } from '../format'

// Port of DTP Tunes' AudioEngine and queue store. Keep one native media
// element for range seeking, lock-screen controls, and playback between views.
export const usePlayer = defineStore('player', () => {
  const audio = new Audio()
  audio.preload = 'metadata'

  const queue = shallowRef<readonly PlayableTrack[]>([])
  const currentIndex = ref(-1)
  const currentTrack = computed(() => queue.value[currentIndex.value])
  const currentTime = ref(0)
  const duration = ref(0)
  const isPlaying = ref(false)
  const volume = ref(audio.volume)
  const muted = ref(audio.muted)
  const error = ref('')
  const session = navigator.mediaSession
  let playRequest = 0

  function syncPlayback() {
    isPlaying.value = !audio.paused && !audio.ended
    if (session) session.playbackState = isPlaying.value ? 'playing' : 'paused'
  }

  async function play() {
    if (!currentTrack.value) return
    const request = ++playRequest
    error.value = ''
    try {
      await audio.play()
    } catch {
      if (request === playRequest && !error.value) error.value = 'Playback could not start. Try Play again.'
    }
    if (request === playRequest) syncPlayback()
  }

  function pause() {
    playRequest++
    audio.pause()
    syncPlayback()
  }

  function seek(seconds: number) {
    if (!currentTrack.value || audio.readyState < 1 || !Number.isFinite(seconds)) return
    audio.currentTime = Math.max(0, Math.min(seconds, duration.value))
    currentTime.value = audio.currentTime
  }

  function setVolume(value: number) {
    audio.volume = Math.max(0, Math.min(1, value))
    audio.muted = false
  }

  function toggleMute() {
    audio.muted = !audio.muted
  }

  function select(index: number, tracks = queue.value) {
    const track = tracks[index]
    if (!track) return
    const previousTrack = currentTrack.value
    queue.value = tracks
    currentIndex.value = index
    if (track.id !== previousTrack?.id || track.audioUrl !== previousTrack.audioUrl) {
      currentTime.value = 0
      duration.value = track.durationSeconds
      audio.src = track.audioUrl
      if (session && typeof MediaMetadata !== 'undefined') {
        session.metadata = new MediaMetadata({
          title: track.title,
          artist: formatArtist(track.artist, track.featuredArtists),
          artwork: track.artworkUrl ? [{ src: new URL(track.artworkUrl, location.href).href }] : [],
        })
      }
    } else if (audio.ended) {
      seek(0)
    }
    void play()
  }

  function toggle() {
    if (isPlaying.value) pause()
    else void play()
  }

  function playFrom(track: PlayableTrack, tracks: readonly PlayableTrack[]) {
    if (currentTrack.value?.id === track.id && currentTrack.value.audioUrl === track.audioUrl) {
      toggle()
      return
    }
    const index = tracks.findIndex((entry) => entry.id === track.id)
    if (index === -1) select(0, [track])
    else select(index, tracks.map((entry) => entry.id === track.id ? track : entry))
  }

  function next() {
    select(currentIndex.value + 1)
  }

  function previous() {
    if (audio.currentTime > 3 || currentIndex.value === 0) seek(0)
    else select(currentIndex.value - 1)
  }

  function updateDuration() {
    if (Number.isFinite(audio.duration)) duration.value = audio.duration
  }

  audio.addEventListener('timeupdate', () => { currentTime.value = audio.currentTime })
  audio.addEventListener('loadedmetadata', updateDuration)
  audio.addEventListener('durationchange', updateDuration)
  audio.addEventListener('play', syncPlayback)
  audio.addEventListener('pause', syncPlayback)
  audio.addEventListener('ended', () => {
    syncPlayback()
    next()
  })
  audio.addEventListener('volumechange', () => {
    volume.value = audio.volume
    muted.value = audio.muted
  })
  audio.addEventListener('error', () => {
    error.value = 'This audio could not be loaded.'
    syncPlayback()
  })

  const mediaActions: [MediaSessionAction, MediaSessionActionHandler][] = [
    ['play', () => { void play() }],
    ['pause', pause],
    ['nexttrack', next],
    ['previoustrack', previous],
    ['seekto', ({ seekTime }) => { if (seekTime !== undefined) seek(seekTime) }],
    ['seekbackward', ({ seekOffset }) => seek(audio.currentTime - (seekOffset ?? 10))],
    ['seekforward', ({ seekOffset }) => seek(audio.currentTime + (seekOffset ?? 10))],
  ]
  for (const [action, handler] of mediaActions) {
    try {
      session?.setActionHandler(action, handler)
    } catch {
      // Media Session actions vary by browser.
    }
  }

  return {
    queue, currentIndex, currentTrack, currentTime, duration, isPlaying, volume, muted, error,
    playFrom, select, toggle, previous, next, seek, setVolume, toggleMute,
  }
})
