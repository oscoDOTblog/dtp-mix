<script setup lang="ts">
import { Upload } from '@lucide/vue'
import { maxAudioBytes } from '@dtp-mix/shared'
import type { AdminTrack, TrackMetadata, UploadGrant } from '@dtp-mix/shared'
import { onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { admin, AdminRequestError } from '../api/admin'
import { catalog as catalogApi, isDemo } from '../api/catalog'
import { imageContentType, readAudioDuration, sendFile, validateImageFile } from '../api/audio-upload'
import AdminNav from '../components/AdminNav.vue'
import { useCatalog } from '../stores/catalog'

const catalog = useCatalog()
const router = useRouter()
const file = ref<File>()
const artwork = ref<File>()
const metadata = reactive<TrackMetadata>({
  title: '', genre: '', description: '', type: 'mix', status: 'draft', allowDownload: false, featuredArtists: '',
})
const grant = ref<UploadGrant>()
const progress = ref(0)
const transferred = ref(false)
const artworkDone = ref(false)
const busy = ref(false)
const phase = ref('')
const error = ref('')
const completed = ref<AdminTrack>()
let controller: AbortController | undefined

function chooseAudio(candidate?: File) {
  if (!candidate || grant.value || busy.value) return
  completed.value = undefined
  error.value = ''
  if (!/\.mp3$/i.test(candidate.name) || candidate.size < 12 || candidate.size > maxAudioBytes) {
    file.value = undefined
    error.value = 'Choose a valid MP3 file up to 500 MB.'
    return
  }
  if (!metadata.title || metadata.title === file.value?.name.replace(/\.mp3$/i, '')) {
    metadata.title = candidate.name.replace(/\.mp3$/i, '').slice(0, 150)
  }
  file.value = candidate
}

function chooseArtwork(candidate?: File) {
  if (!candidate || busy.value || artworkDone.value) return
  error.value = ''
  const invalid = validateImageFile(candidate)
  if (invalid) {
    artwork.value = undefined
    error.value = invalid
    return
  }
  artwork.value = candidate
}

async function waitForTrack(id: string, signal: AbortSignal) {
  let progress = await admin.complete(id, signal)
  const until = Date.now() + 180_000
  while (progress.state === 'processing' && Date.now() < until) {
    await new Promise((resolve) => window.setTimeout(resolve, 1500))
    signal.throwIfAborted()
    progress = await admin.uploadStatus(id, signal)
  }
  if (progress.state === 'complete') return progress.track
  throw new Error('Storage is still preparing this track. Check the library or retry saving in a moment.')
}

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

// Land on the finished track page as soon as its waveform reaches the CDN, so
// the player never opens with a bare timeline. Falls back to a plain timeline
// if the waveform is still processing.
async function openTrack(track: AdminTrack, signal: AbortSignal) {
  if (!isDemo) {
    const until = Date.now() + 25_000
    let withWaveform = false
    while (!withWaveform && Date.now() < until) {
      signal.throwIfAborted()
      try {
        withWaveform = (await catalogApi.track(track.slug, signal)).waveformUrl !== undefined
      } catch {
        // The catalog can briefly miss a fresh release; keep polling.
      }
      if (!withWaveform) await pause(1_200)
    }
  }
  signal.throwIfAborted()
  await router.push({ name: 'track', params: { slug: track.slug } })
}

async function upload() {
  const audio = file.value
  if (busy.value || !audio) return
  busy.value = true
  error.value = ''
  completed.value = undefined
  controller = new AbortController()
  const { signal } = controller
  try {
    if (!grant.value) {
      phase.value = 'Preparing upload…'
      progress.value = 0
      const durationSeconds = await readAudioDuration(audio)
      signal.throwIfAborted()
      grant.value = await admin.grant({ ...metadata, durationSeconds, fileSizeBytes: audio.size }, signal)
    }
    if (!transferred.value) {
      phase.value = 'Uploading audio…'
      await sendFile(grant.value.target, audio, 'audio/mpeg', signal, (value) => { progress.value = value })
      transferred.value = true
    }
    if (artwork.value && !artworkDone.value) {
      phase.value = 'Uploading artwork…'
      progress.value = 0
      const { target } = await admin.artworkGrant(grant.value.id, artwork.value.size, imageContentType(artwork.value))
      await sendFile(target, artwork.value, imageContentType(artwork.value), signal, (value) => { progress.value = value })
      await admin.artworkComplete(grant.value.id)
      artworkDone.value = true
    }
    signal.throwIfAborted()
    phase.value = 'Validating and saving…'
    completed.value = await waitForTrack(grant.value.id, signal)
    grant.value = undefined
    transferred.value = false
    artworkDone.value = false
    artwork.value = undefined
    file.value = undefined
    Object.assign(metadata, { title: '', genre: '', description: '', type: 'mix', status: 'draft', allowDownload: false, featuredArtists: '' })
    if (completed.value.status === 'published') {
      void catalog.loadTracks()
      phase.value = 'Opening track…'
      await openTrack(completed.value, signal)
    }
  } catch (cause) {
    if (signal.aborted) return
    error.value = cause instanceof Error ? cause.message : 'Audio could not be uploaded.'
    if (grant.value && cause instanceof AdminRequestError) {
      if (cause.status === 404) {
        grant.value = undefined
        transferred.value = false
        artworkDone.value = false
      } else if (cause.status === 422 || ((!transferred.value || !artworkDone.value) && cause.status === 403)) {
        // These failures require a different file or a new signed upload policy.
        await admin.cancel(grant.value.id).catch(() => undefined)
        grant.value = undefined
        transferred.value = false
        artworkDone.value = false
        if (cause.status === 422) file.value = undefined
      }
    }
  } finally {
    busy.value = false
    phase.value = ''
  }
}

async function cancel() {
  if (busy.value || !grant.value) return
  busy.value = true
  phase.value = 'Discarding upload…'
  try {
    await admin.cancel(grant.value.id)
    grant.value = undefined
    transferred.value = false
    artworkDone.value = false
    progress.value = 0
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The upload could not be cancelled.'
  } finally {
    busy.value = false
    phase.value = ''
  }
}

onUnmounted(() => controller?.abort())
</script>

<template>
  <section class="manage-page" aria-labelledby="upload-title">
    <AdminNav />
    <div class="admin-panel">
      <div class="eyebrow"><Upload :size="15" /> Music library</div>
      <h1 id="upload-title">Upload a track<span>.</span></h1>
      <p>Choose an MP3 up to 500 MB. Save it as a draft or publish it to the artist page.</p>
      <p v-if="completed" class="form-notice" role="status">
        {{ completed.title }} {{ completed.status === 'published' ? 'was published.' : 'was saved as a draft.' }}
        <RouterLink v-if="completed.status === 'published'" :to="{ name: 'track', params: { slug: completed.slug } }">Open track</RouterLink>
        <RouterLink v-else :to="{ name: 'library' }">Open library</RouterLink>
      </p>
      <form class="admin-form" @submit.prevent="upload">
        <fieldset class="manage-fields" :disabled="busy || !!grant">
          <div class="upload-drop" @dragover.prevent @drop.prevent="chooseAudio($event.dataTransfer?.files[0])">
            <label for="upload-file">MP3 file</label>
            <div class="upload-drop__row">
              <label class="button button--secondary upload-drop__button" for="upload-file">
                {{ file ? 'Replace MP3' : 'Choose MP3' }}
                <input id="upload-file" type="file" accept="audio/mpeg,.mp3" @change="chooseAudio(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
              </label>
              <span class="mono upload-drop__file">{{ file?.name ?? 'Select a file or drop it here' }}</span>
            </div>
          </div>
          <div class="upload-drop">
            <label for="upload-artwork">Cover artwork</label>
            <div class="upload-drop__row">
              <label class="button button--secondary upload-drop__button" for="upload-artwork">
                {{ artworkDone ? 'Artwork uploaded' : 'Choose artwork' }}
                <input id="upload-artwork" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" :disabled="artworkDone" @change="chooseArtwork(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
              </label>
              <span class="mono upload-drop__file">{{ artworkDone ? 'Cover art is in. It ships with the upload.' : artwork?.name ?? 'Optional · JPEG, PNG, or WebP up to 10 MB' }}</span>
            </div>
          </div>
          <label>Track title <input v-model="metadata.title" required maxlength="150" /></label>
          <label>Genre <input v-model="metadata.genre" maxlength="80" /></label>
          <label>Featured artists
            <input v-model="metadata.featuredArtists" maxlength="200" placeholder="e.g. Jerry Clavier, Alex Hyper" />
          </label>
          <label>Track type
            <select v-model="metadata.type"><option value="mix">Mix</option><option value="single">Single</option></select>
          </label>
          <label class="manage-fields__full">Description <textarea v-model="metadata.description" rows="4" maxlength="3500"></textarea></label>
          <label>Visibility
            <select v-model="metadata.status"><option value="draft">Draft</option><option value="published">Public</option></select>
          </label>
          <label class="field-check"><input v-model="metadata.allowDownload" type="checkbox" /> Allow downloads</label>
        </fieldset>
        <p v-if="phase" role="status">{{ phase }}</p>
        <progress v-if="busy && grant" :value="progress" max="100" aria-label="Audio upload progress">{{ progress }}%</progress>
        <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
        <div class="manage-actions">
          <button class="button button--primary" :disabled="busy || !file" type="submit">
            {{ transferred ? 'Retry save' : grant ? 'Retry upload' : 'Upload track' }}
          </button>
          <button v-if="busy && phase === 'Uploading audio…'" class="button button--secondary" type="button" @click="controller?.abort()">Stop transfer</button>
          <button v-if="grant && !busy" class="button button--secondary" type="button" @click="cancel">Discard pending upload</button>
        </div>
      </form>
    </div>
  </section>
</template>
