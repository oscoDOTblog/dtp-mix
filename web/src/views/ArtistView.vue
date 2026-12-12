<script setup lang="ts">
import { ArrowDown, ArrowUpRight, MapPin, Play } from '@lucide/vue'
import { computed } from 'vue'
import { isDemo } from '../api/catalog'
import { useCatalog } from '../stores/catalog'
import { usePlayer } from '../stores/player'
import { useAuth } from '../stores/auth'
import TrackRow from '../components/TrackRow.vue'

const catalog = useCatalog()
const player = usePlayer()
const auth = useAuth()
const latestIndex = computed(() => catalog.tracks.reduce((latest, track, index, tracks) => (
  track.publishedAt > tracks[latest].publishedAt ? index : latest
), 0))
const links = computed(() => (catalog.profile?.links ?? []).filter(({ url }) => {
  try { return ['https:', 'http:'].includes(new URL(url).protocol) } catch { return false }
}))
</script>

<template>
  <section v-if="catalog.profile" class="hero" aria-labelledby="artist-name">
    <div class="hero__copy">
      <div class="eyebrow">Independent music archive</div>
      <div class="hero__name">
        <img v-if="catalog.profile.profileImageUrl" :src="catalog.profile.profileImageUrl" alt="" width="76" height="76" />
        <h1 id="artist-name">{{ catalog.profile.artistName }}<span>.</span></h1>
      </div>
      <p v-if="catalog.profile.location" class="hero__location mono"><MapPin :size="14" />{{ catalog.profile.location }}</p>
      <p v-if="catalog.profile.bio" class="hero__bio">{{ catalog.profile.bio }}</p>
      <div class="hero__actions">
        <button v-if="catalog.tracks.length" type="button" class="button button--primary" @click="player.select(latestIndex, catalog.tracks)">
          <Play :size="15" fill="currentColor" /> Play latest
        </button>
        <a v-for="link in links" :key="link.url" class="button button--secondary" :href="link.url" target="_blank" rel="noopener noreferrer">
          {{ link.label }} <ArrowUpRight :size="16" />
        </a>
      </div>
    </div>
    <figure v-if="catalog.profile.bannerImageUrl" class="hero__art" :class="{ 'hero__art--demo': isDemo }">
      <img :src="catalog.profile.bannerImageUrl" alt="" />
      <figcaption v-if="isDemo" class="mono"><span><i></i> Figure 01</span><span>East Bay frequencies</span></figcaption>
    </figure>
  </section>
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
    <footer class="archive__footer mono">
      <span v-if="isDemo">Demo catalog · Original audio sketches</span>
      <RouterLink :to="{ name: auth.authenticated ? 'settings' : 'login' }">{{ auth.authenticated ? 'Settings' : 'Admin login' }}</RouterLink>
    </footer>
  </section>
</template>
