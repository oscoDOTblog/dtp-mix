<script setup lang="ts">
import { ArrowDown, ArrowUpRight, Play } from '@lucide/vue'
import { computed } from 'vue'
import { isDemo } from '../api/catalog'
import { useCatalog } from '../stores/catalog'
import { usePlayer } from '../stores/player'
import BrandMark from '../components/BrandMark.vue'
import TrackRow from '../components/TrackRow.vue'

const catalog = useCatalog()
const player = usePlayer()
const latestIndex = computed(() => catalog.tracks.reduce((latest, track, index, tracks) => (
  track.publishedAt > tracks[latest].publishedAt ? index : latest
), 0))
const links = computed(() => (catalog.profile?.links ?? []).filter(({ url }) => {
  try { return ['https:', 'http:'].includes(new URL(url).protocol) } catch { return false }
}))
</script>

<template>
  <template v-if="catalog.profile">
    <section class="banner" aria-labelledby="artist-name">
      <img v-if="catalog.profile.bannerImageUrl" class="banner__image" :src="catalog.profile.bannerImageUrl" alt="" />
      <div v-else class="banner__image banner__image--fallback" aria-hidden="true"></div>
      <div class="banner__overlay">
        <div class="frame banner__inner">
          <img v-if="catalog.profile.profileImageUrl" class="banner__avatar" :src="catalog.profile.profileImageUrl" alt="" />
          <span v-else class="banner__avatar banner__avatar--fallback" aria-hidden="true"><BrandMark /></span>
          <div class="banner__identity">
            <h1 id="artist-name" class="banner__name">{{ catalog.profile.artistName }}<span>.</span></h1>
            <p v-if="catalog.profile.location" class="banner__location">{{ catalog.profile.location }}</p>
          </div>
        </div>
      </div>
    </section>
    <section class="hero">
      <div class="eyebrow">Independent music archive</div>
      <p v-if="catalog.profile.bio" class="hero__bio">{{ catalog.profile.bio }}</p>
      <div class="hero__actions">
        <button v-if="catalog.tracks.length" type="button" class="button button--primary" @click="player.select(latestIndex, catalog.tracks)">
          <Play :size="15" fill="currentColor" /> Play latest
        </button>
        <a v-for="link in links" :key="link.url" class="button button--secondary" :href="link.url" target="_blank" rel="noopener noreferrer">
          {{ link.label }} <ArrowUpRight :size="16" />
        </a>
      </div>
    </section>
  </template>
  <section v-else class="hero hero--status">
    <div v-if="catalog.profileError">
      <h1>Artist profile unavailable</h1>
      <button type="button" class="button button--secondary" @click="catalog.loadProfile()">Try again</button>
    </div>
    <p v-else role="status">Loading artist profile…</p>
  </section>

  <section id="tracks" class="archive" aria-labelledby="tracks-title">
    <header class="archive__header">
      <div>
        <div class="eyebrow"><ArrowDown :size="13" /> The archive</div>
        <h2 id="tracks-title">Tracks<span>.</span></h2>
      </div>
      <span v-if="!catalog.loadingTracks && !catalog.tracksError" class="archive__count mono">
        {{ String(catalog.tracks.length).padStart(2, '0') }} {{ catalog.tracks.length === 1 ? 'release' : 'releases' }}
      </span>
    </header>
    <p v-if="catalog.loadingTracks" class="archive__status" role="status">Loading tracks…</p>
    <div v-else-if="catalog.tracksError" class="archive__status">
      <p>Tracks could not be loaded.</p>
      <button type="button" class="button button--secondary" @click="catalog.loadTracks()">Try again</button>
    </div>
    <p v-else-if="!catalog.tracks.length" class="archive__status">No tracks have been published yet.</p>
    <ol v-else class="track-list">
      <TrackRow v-for="(track, index) in catalog.tracks" :key="track.id" :track="track" :index="index" />
    </ol>
    <footer v-if="isDemo" class="archive__footer mono"><span>Demo catalog · Original audio sketches</span><span>DTP / MIX</span></footer>
  </section>
</template>
