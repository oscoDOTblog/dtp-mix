<script setup lang="ts">
import { AudioLines, Plus } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import type { AdminTrack } from '@dtp-mix/shared'
import { admin } from '../api/admin'
import AdminNav from '../components/AdminNav.vue'
import { formatDuration } from '../format'

const tracks = ref<AdminTrack[]>()
const error = ref('')
async function load() {
  error.value = ''
  try { tracks.value = await admin.tracks() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'The library could not be loaded.' }
}
onMounted(load)
</script>

<template>
  <section class="manage-page" aria-labelledby="library-title">
    <AdminNav />
    <div class="admin-panel">
      <header class="manage-header">
        <div><div class="eyebrow"><AudioLines :size="15" /> Private library</div><h1 id="library-title">Music library<span>.</span></h1></div>
        <RouterLink class="button button--primary" :to="{ name: 'upload' }"><Plus :size="16" /> Upload</RouterLink>
      </header>
      <p v-if="error" role="alert" class="admin-error">{{ error }}</p>
      <button v-if="error" class="button button--secondary" type="button" @click="load">Try again</button>
      <p v-else-if="!tracks" role="status">Loading tracks…</p>
      <p v-else-if="!tracks.length">No uploads yet.</p>
      <ul v-else class="manage-tracks">
        <li v-for="track in tracks" :key="track.id">
          <div>
            <RouterLink v-if="track.status === 'published'" :to="{ name: 'track', params: { slug: track.slug } }">{{ track.title }}</RouterLink>
            <strong v-else>{{ track.title }}</strong>
            <p class="mono">{{ formatDuration(track.durationSeconds) }} · {{ (track.fileSizeBytes / 1_000_000).toFixed(2) }} MB</p>
          </div>
          <span class="mono manage-tracks__status" :class="{ 'manage-tracks__status--public': track.status === 'published' }">{{ track.status }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>
