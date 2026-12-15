<script setup lang="ts">
import { AudioLines, ChevronRight, Download, Pause, Play, Share2 } from '@lucide/vue'
import type { PublishedTrack } from '@dtp-mix/shared'
import { computed } from 'vue'
import { usePlayer } from '../stores/player'
import { useCatalog } from '../stores/catalog'
import { formatDate, formatDuration } from '../format'
import { useTrackShare } from '../composables/useTrackShare'
import Waveform from './Waveform.vue'

const props = defineProps<{ track: PublishedTrack }>()
const player = usePlayer()
const catalog = useCatalog()
const active = computed(() => player.currentTrack?.id === props.track.id)
const playing = computed(() => active.value && player.isPlaying)
const detailRoute = computed(() => ({ name: 'track', params: { slug: props.track.slug } }))
const showGenre = computed(() => catalog.settings?.showGenre !== false && !!props.track.genre)
const showDate = computed(() => catalog.settings?.showUploadDate !== false && !!props.track.publishedAt)
const { shareTrack, sharingMessage, manualLink, linkInput } = useTrackShare(() => props.track)
</script>

<template>
  <li class="track-row" :class="{ 'track-row--active': active }">
    <div class="track-row__cover" aria-hidden="true">
      <img v-if="track.artworkUrl" :src="track.artworkUrl" alt="" width="216" height="216" loading="lazy" />
      <AudioLines v-else :size="38" />
    </div>
    <header class="track-row__header">
      <button class="track-row__play" type="button" :aria-label="`${playing ? 'Pause' : 'Play'} ${track.title}`" @click="player.playFrom(track, catalog.tracks)">
        <Pause v-if="playing" :size="20" fill="currentColor" /><Play v-else :size="20" fill="currentColor" />
      </button>
      <div class="track-row__title">
        <p>{{ track.artist }}<template v-if="track.featuredArtists"> · feat. {{ track.featuredArtists }}</template></p>
        <RouterLink :to="detailRoute">{{ track.title }}</RouterLink>
      </div>
      <div class="track-row__meta">
        <time v-if="showDate" :datetime="track.publishedAt">{{ formatDate(track.publishedAt) }}</time>
        <span v-if="showGenre" class="track-row__genre"># {{ track.genre }}</span>
      </div>
    </header>
    <div class="track-row__wave">
      <Waveform
        mirrored :title="track.title" :url="track.waveformUrl"
        :duration="active ? player.duration : track.durationSeconds" :position="active ? player.currentTime : 0"
        :interactive="active" @seek="player.seek"
      />
      <span class="track-row__duration mono">{{ formatDuration(track.durationSeconds) }}</span>
    </div>
    <div class="track-row__actions">
      <button class="icon-button" type="button" :aria-label="`Share ${track.title}`" title="Share" @click="shareTrack"><Share2 :size="17" /></button>
      <a v-if="track.downloadUrl" class="icon-button" :href="track.downloadUrl" download :aria-label="`Download ${track.title}`" title="Download"><Download :size="17" /></a>
      <RouterLink class="icon-button" :to="detailRoute" :aria-label="`Open ${track.title}`" title="Track details"><ChevronRight :size="18" /></RouterLink>
      <span class="track-row__share-status" role="status">{{ sharingMessage }}</span>
      <label v-if="manualLink" class="detail__share-link">
        Track link
        <input ref="linkInput" type="url" readonly :value="manualLink" />
      </label>
    </div>
  </li>
</template>
