<script setup lang="ts">
import { ArrowLeft, AudioLines, Download, Link2, Pause, Play } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import type { PublishedTrack } from '@dtp-mix/shared'
import { catalog, CatalogError } from '../api/catalog'
import Waveform from '../components/Waveform.vue'
import { formatDate, formatDuration } from '../format'
import { useCatalog } from '../stores/catalog'
import { usePlayer } from '../stores/player'

const props = defineProps<{ slug: string }>()
const emit = defineEmits<{ 'page-title': [title: string] }>()
const site = useCatalog()
const player = usePlayer()
const track = ref<PublishedTrack>()
const state = ref<'loading' | 'ready' | 'missing' | 'error'>('loading')
const retry = ref(0)
const active = computed(() => !!track.value && player.currentTrack?.id === track.value.id)
const playing = computed(() => active.value && player.isPlaying)
const sharingMessage = ref('')
const manualLink = ref('')
const linkInput = ref<HTMLInputElement>()

watch([() => props.slug, retry], async ([slug], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  state.value = 'loading'
  track.value = undefined
  sharingMessage.value = ''
  manualLink.value = ''
  try {
    const result = await catalog.track(slug, controller.signal)
    if (controller.signal.aborted) return
    track.value = result
    state.value = 'ready'
    emit('page-title', result.title)
  } catch (error) {
    if (controller.signal.aborted) return
    state.value = error instanceof CatalogError && error.status === 404 ? 'missing' : 'error'
  }
}, { immediate: true })

async function shareTrack() {
  const current = track.value
  if (!current) return
  const url = new URL(location.pathname, location.origin).href
  sharingMessage.value = ''
  manualLink.value = ''
  if (navigator.share) {
    try {
      await navigator.share({ title: current.title, url })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    if (track.value === current) sharingMessage.value = 'Link copied'
  } catch {
    if (track.value !== current) return
    manualLink.value = url
    await nextTick()
    linkInput.value?.focus()
    linkInput.value?.select()
  }
}
</script>

<template>
  <div class="track-detail">
    <RouterLink class="back-link mono" :to="{ name: 'artist', hash: '#tracks' }"><ArrowLeft :size="16" /> Track archive</RouterLink>
    <article v-if="track" class="detail">
      <div class="detail__cover">
        <img v-if="track.artworkUrl" :src="track.artworkUrl" alt="" width="400" height="400" />
        <AudioLines v-else :size="60" aria-hidden="true" />
      </div>
      <div class="detail__copy">
        <div class="eyebrow">{{ track.type === 'mix' ? 'DJ Mix' : 'Single' }}</div>
        <h1>{{ track.title }}</h1>
        <p class="detail__artist">{{ track.artist }}</p>
        <div class="detail__meta mono">
          <span v-if="site.settings?.showGenre !== false && track.genre">{{ track.genre }}</span>
          <span>{{ formatDuration(track.durationSeconds) }}</span>
          <time v-if="site.settings?.showUploadDate !== false && track.publishedAt" :datetime="track.publishedAt">{{ formatDate(track.publishedAt) }}</time>
        </div>
        <Waveform
          :title="track.title" :url="track.waveformUrl" :duration="active ? player.duration : track.durationSeconds"
          :position="active ? player.currentTime : 0" :interactive="active" @seek="player.seek"
        />
        <p v-if="track.description" class="detail__description">{{ track.description }}</p>
        <div class="detail__actions">
          <button type="button" class="button button--primary" @click="player.playFrom(track, site.tracks)">
            <Pause v-if="playing" :size="16" fill="currentColor" /><Play v-else :size="16" fill="currentColor" />
            {{ playing ? 'Pause track' : 'Play track' }}
          </button>
          <button type="button" class="button button--secondary" @click="shareTrack"><Link2 :size="16" /> Share</button>
          <a v-if="track.downloadUrl" class="button button--secondary" :href="track.downloadUrl" download><Download :size="16" /> Download</a>
        </div>
        <p class="detail__share-status" role="status">{{ sharingMessage }}</p>
        <label v-if="manualLink" class="detail__share-link">
          Track link
          <input ref="linkInput" type="url" readonly :value="manualLink" />
        </label>
      </div>
    </article>
    <p v-else-if="state === 'loading'" role="status">Loading track…</p>
    <div v-else class="archive__status">
      <h1>{{ state === 'missing' ? 'Track not found' : 'Track unavailable' }}</h1>
      <p>{{ state === 'missing' ? 'This track may have been moved or unpublished.' : 'The track could not be loaded.' }}</p>
      <button v-if="state === 'error'" type="button" class="button button--secondary" @click="retry++">Try again</button>
    </div>
  </div>
</template>
