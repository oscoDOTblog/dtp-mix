<script setup lang="ts">
import { AudioLines, ChevronRight, Pause, Play } from '@lucide/vue'
import type { PublishedTrack } from '@dtp-mix/shared'
import { computed } from 'vue'
import { usePlayer } from '../stores/player'
import { useCatalog } from '../stores/catalog'
import { formatDuration } from '../format'
import Waveform from './Waveform.vue'

const props = defineProps<{ track: PublishedTrack; index: number }>()
const player = usePlayer()
const catalog = useCatalog()
const active = computed(() => player.currentTrack?.id === props.track.id)
const playing = computed(() => active.value && player.isPlaying)
</script>

<template>
  <li class="track-row" :class="{ 'track-row--active': active }">
    <span class="track-row__index mono" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
    <button class="track-row__cover" type="button" :aria-label="`${playing ? 'Pause' : 'Play'} ${track.title}`" @click="player.playFrom(track, catalog.tracks)">
      <img v-if="track.artworkUrl" :src="track.artworkUrl" alt="" width="58" height="58" />
      <AudioLines v-else :size="24" aria-hidden="true" />
      <span class="track-row__play"><Pause v-if="playing" :size="16" fill="currentColor" /><Play v-else :size="16" fill="currentColor" /></span>
    </button>
    <div class="track-row__title">
      <RouterLink :to="{ name: 'track', params: { slug: track.slug } }">{{ track.title }}</RouterLink>
      <div class="mono track-row__meta">
        <span v-if="catalog.settings?.showGenre !== false && track.genre">{{ track.genre }}</span>
        <span>{{ track.type === 'mix' ? 'DJ Mix' : 'Single' }}</span>
      </div>
    </div>
    <Waveform
      class="track-row__wave" :title="track.title" :url="track.waveformUrl"
      :duration="active ? player.duration : track.durationSeconds" :position="active ? player.currentTime : 0"
      :interactive="active" @seek="player.seek"
    />
    <span class="track-row__duration mono">{{ formatDuration(track.durationSeconds) }}</span>
    <RouterLink class="track-row__open icon-button" :to="{ name: 'track', params: { slug: track.slug } }" :aria-label="`Open ${track.title}`">
      <ChevronRight :size="17" />
    </RouterLink>
  </li>
</template>
