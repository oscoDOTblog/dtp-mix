<script setup lang="ts">
import { ArrowLeft, AudioLines, Download, Link2, Pause, Play } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import type { PublishedTrack } from '@dtp-mix/shared'
import { catalog, CatalogError } from '../api/catalog'
import Waveform from '../components/Waveform.vue'
import { formatDate, formatDuration } from '../format'
import { useTrackShare } from '../composables/useTrackShare'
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
const { shareTrack, sharingMessage, manualLink, linkInput } = useTrackShare(() => track.value)

watch([() => props.slug, retry], async ([slug], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  state.value = 'loading'
  track.value = undefined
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
        <div class="eyebrow">{{ track.type === 'mix' ? 'Mix' : 'Single' }}</div>
        <h1>{{ track.title }}</h1>
        <p class="detail__artist">{{ track.artist }}<template v-if="track.featuredArtists"> · feat. {{ track.featuredArtists }}</template></p>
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
