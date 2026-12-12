<script setup lang="ts">
import { AudioLines, ListMusic, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from '@lucide/vue'
import { ref } from 'vue'
import { formatDuration } from '../format'
import { usePlayer } from '../stores/player'
import BrandMark from './BrandMark.vue'

const player = usePlayer()
const queueOpen = ref(false)
</script>

<template>
  <footer class="player" aria-label="Audio player" @keydown.escape="queueOpen = false">
    <div v-if="player.error" class="player__error" role="alert">{{ player.error }}</div>
    <section v-if="queueOpen" id="playback-queue" class="queue" aria-label="Playback queue">
      <header class="queue__header"><span>Playback queue</span><span class="mono">{{ player.queue.length }} tracks</span></header>
      <ol>
        <li v-for="(track, index) in player.queue" :key="track.id">
          <button type="button" :aria-current="index === player.currentIndex ? 'true' : undefined" @click="player.select(index)">
            <span class="mono">{{ String(index + 1).padStart(2, '0') }}</span><span>{{ track.title }}</span>
            <AudioLines v-if="index === player.currentIndex" :size="16" aria-hidden="true" />
          </button>
        </li>
      </ol>
    </section>
    <div class="player__inner frame">
      <div class="player__track">
        <img v-if="player.currentTrack?.artworkUrl" :src="player.currentTrack.artworkUrl" alt="" width="44" height="44" />
        <div v-else class="player__mark"><BrandMark /></div>
        <div class="player__track-text">
          <div class="mono player__caption">{{ player.currentTrack ? player.currentTrack.artist : 'Now playing' }}</div>
          <p>{{ player.currentTrack?.title ?? 'Select a track' }}</p>
        </div>
      </div>
      <div class="player__transport">
        <button type="button" class="icon-button" aria-label="Previous track" :disabled="!player.currentTrack" @click="player.previous">
          <SkipBack :size="17" fill="currentColor" />
        </button>
        <button type="button" class="player__toggle" :aria-label="player.isPlaying ? 'Pause' : 'Play'" :disabled="!player.currentTrack" @click="player.toggle">
          <Pause v-if="player.isPlaying" :size="17" fill="currentColor" /><Play v-else :size="17" fill="currentColor" />
        </button>
        <button type="button" class="icon-button" aria-label="Next track" :disabled="player.currentIndex + 1 >= player.queue.length" @click="player.next">
          <SkipForward :size="17" fill="currentColor" />
        </button>
      </div>
      <div class="player__timeline">
        <span class="mono">{{ formatDuration(player.currentTime) }}</span>
        <input
          type="range" aria-label="Playback position" step="0.1" min="0" :max="player.duration || 1"
          :value="Math.min(player.currentTime, player.duration)" :disabled="!player.duration"
          :aria-valuetext="`${formatDuration(player.currentTime)} of ${formatDuration(player.duration)}`"
          @input="player.seek(Number(($event.target as HTMLInputElement).value))"
        />
        <span class="mono">{{ formatDuration(player.duration) }}</span>
      </div>
      <div class="player__utilities">
        <div class="player__volume">
          <button type="button" class="icon-button" :aria-label="player.muted ? 'Unmute' : 'Mute'" @click="player.toggleMute">
            <VolumeX v-if="player.muted || player.volume === 0" :size="18" /><Volume2 v-else :size="18" />
          </button>
          <input
            type="range" aria-label="Volume" min="0" max="1" step="0.01"
            :value="player.muted ? 0 : player.volume"
            @input="player.setVolume(Number(($event.target as HTMLInputElement).value))"
          />
        </div>
        <button
          type="button" class="icon-button player__queue-button" aria-label="Playback queue" :aria-expanded="queueOpen"
          :aria-controls="queueOpen ? 'playback-queue' : undefined" :disabled="!player.queue.length" @click="queueOpen = !queueOpen"
        ><ListMusic :size="19" /></button>
      </div>
    </div>
  </footer>
</template>
