<script setup lang="ts">
import { ArrowDown, ArrowUp, AudioLines, Eye, EyeOff, Image as ImageIcon, Pencil, Plus, Trash2, X } from '@lucide/vue'
import type { AdminTrack, TrackMetadata } from '@dtp-mix/shared'
import { onMounted, reactive, ref, watch } from 'vue'
import { admin, AdminRequestError } from '../api/admin'
import { imageContentType, sendFile, validateImageFile } from '../api/audio-upload'
import AdminNav from '../components/AdminNav.vue'
import { formatDuration } from '../format'

const tracks = ref<AdminTrack[]>()
const error = ref('')
const acting = ref(false)
const editing = ref<AdminTrack>()
const editForm = reactive<TrackMetadata>({ title: '', genre: '', description: '', type: 'mix', status: 'draft', allowDownload: false, featuredArtists: '' })
const editSaving = ref(false)
const editError = ref('')
const editArtwork = ref<File>()
const artworkPreview = ref('')
const confirmingDelete = ref('')

watch(editArtwork, (file, _previous, onCleanup) => {
  artworkPreview.value = file ? URL.createObjectURL(file) : ''
  if (file) {
    const url = artworkPreview.value
    onCleanup(() => URL.revokeObjectURL(url))
  }
})

async function load() {
  error.value = ''
  try { tracks.value = await admin.tracks() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : 'The library could not be loaded.' }
}
onMounted(load)

function openEdit(track: AdminTrack) {
  editing.value = track
  editError.value = ''
  Object.assign(editForm, {
    title: track.title, genre: track.genre, description: track.description,
    type: track.type, status: track.status, allowDownload: track.allowDownload,
    featuredArtists: track.featuredArtists ?? '',
  })
}

function closeEdit() {
  if (editSaving.value) return
  editing.value = undefined
  editArtwork.value = undefined
  editError.value = ''
}

function chooseArtwork(input: HTMLInputElement) {
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const invalid = validateImageFile(file)
  editError.value = invalid ?? ''
  if (!invalid) editArtwork.value = file
}

async function saveEdit() {
  if (!editing.value || editSaving.value) return
  editSaving.value = true
  editError.value = ''
  try {
    let artworkUploadId: string | undefined
    const file = editArtwork.value
    if (file) {
      const contentType = imageContentType(file)
      const grant = await admin.imageGrant(file.size, contentType)
      await sendFile(grant.target, file, contentType, new AbortController().signal, () => undefined)
      artworkUploadId = grant.id
    }
    const updated = await admin.updateTrack(editing.value.id, { ...editForm }, artworkUploadId)
    tracks.value = tracks.value?.map((track) => track.id === updated.id ? updated : track)
    editing.value = undefined
    editArtwork.value = undefined
  } catch (cause) {
    editError.value = cause instanceof Error ? cause.message : 'The track could not be saved.'
  } finally {
    editSaving.value = false
  }
}

async function togglePublish(track: AdminTrack) {
  if (acting.value) return
  acting.value = true
  error.value = ''
  try {
    const updated = await admin.updateTrack(track.id, {
      title: track.title, genre: track.genre, description: track.description,
      type: track.type, status: track.status === 'published' ? 'draft' : 'published',
      allowDownload: track.allowDownload, featuredArtists: track.featuredArtists ?? '',
    })
    tracks.value = tracks.value?.map((entry) => entry.id === updated.id ? updated : entry)
  } catch (cause) {
    error.value = cause instanceof AdminRequestError ? cause.message : 'The track status could not be changed.'
  } finally {
    acting.value = false
  }
}

async function move(track: AdminTrack, offset: number) {
  const list = tracks.value
  if (!list || acting.value) return
  const from = list.findIndex((entry) => entry.id === track.id)
  const to = from + offset
  if (from === -1 || to < 0 || to >= list.length) return
  const order = list.map((entry) => entry.id)
  ;[order[from], order[to]] = [order[to], order[from]]
  const optimistic = [...list]
  ;[optimistic[from], optimistic[to]] = [optimistic[to], optimistic[from]]
  tracks.value = optimistic
  acting.value = true
  error.value = ''
  try {
    await admin.setOrder(order)
  } catch (cause) {
    tracks.value = list
    error.value = cause instanceof AdminRequestError ? cause.message : 'The track order could not be saved.'
  } finally {
    acting.value = false
  }
}

async function removeTrack(track: AdminTrack) {
  if (acting.value) return
  if (confirmingDelete.value !== track.id) {
    confirmingDelete.value = track.id
    return
  }
  acting.value = true
  confirmingDelete.value = ''
  error.value = ''
  try {
    await admin.deleteTrack(track.id)
    tracks.value = tracks.value?.filter((entry) => entry.id !== track.id)
  } catch (cause) {
    error.value = cause instanceof AdminRequestError ? cause.message : 'The track could not be deleted.'
  } finally {
    acting.value = false
  }
}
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
      <button v-if="error && !tracks?.length" class="button button--secondary" type="button" @click="load">Try again</button>
      <p v-else-if="!tracks" role="status">Loading tracks…</p>
      <p v-else-if="!tracks.length">No uploads yet.</p>
      <ul v-else class="manage-tracks">
        <li v-for="(track, index) in tracks" :key="track.id">
          <div v-if="track.artworkUrl" class="manage-tracks__art"><img :src="track.artworkUrl" alt="" width="46" height="46" /></div>
          <div class="manage-tracks__title">
            <RouterLink v-if="track.status === 'published'" :to="{ name: 'track', params: { slug: track.slug } }">{{ track.title }}</RouterLink>
            <strong v-else>{{ track.title }}</strong>
            <p class="mono">{{ formatDuration(track.durationSeconds) }} · {{ (track.fileSizeBytes / 1_000_000).toFixed(2) }} MB</p>
          </div>
          <span class="mono manage-tracks__status" :class="{ 'manage-tracks__status--public': track.status === 'published' }">{{ track.status }}</span>
          <span class="manage-tracks__actions">
            <button class="icon-button" type="button" aria-label="Move track up" :disabled="acting || index === 0" @click="move(track, -1)"><ArrowUp :size="16" /></button>
            <button class="icon-button" type="button" aria-label="Move track down" :disabled="acting || index === tracks.length - 1" @click="move(track, 1)"><ArrowDown :size="16" /></button>
            <button class="icon-button" type="button" aria-label="Edit track" :disabled="acting" @click="openEdit(track)"><Pencil :size="16" /></button>
            <button
              class="icon-button" type="button" :disabled="acting"
              :aria-label="track.status === 'published' ? 'Unpublish track' : 'Publish track'"
              @click="togglePublish(track)"
            ><EyeOff v-if="track.status === 'published'" :size="16" /><Eye v-else :size="16" /></button>
            <button
              class="icon-button manage-tracks__delete" type="button" :disabled="acting"
              :aria-label="confirmingDelete === track.id ? 'Confirm delete' : 'Delete track'"
              @click="removeTrack(track)"
            ><Trash2 :size="16" /></button>
          </span>
        </li>
      </ul>
    </div>

    <div v-if="editing" class="modal-overlay" @keydown.escape="closeEdit" @click.self="closeEdit">
      <div class="admin-panel modal-panel" role="dialog" aria-modal="true" aria-labelledby="edit-title">
        <header class="manage-header">
          <h2 id="edit-title">Edit track<span>.</span></h2>
          <button class="icon-button" type="button" aria-label="Close editor" @click="closeEdit"><X :size="17" /></button>
        </header>
        <form class="admin-form" @submit.prevent="saveEdit">
          <fieldset class="manage-fields" :disabled="editSaving">
            <label>Track title <input v-model="editForm.title" required maxlength="150" /></label>
            <label>Genre <input v-model="editForm.genre" maxlength="80" /></label>
            <label>Featured artists
              <input v-model="editForm.featuredArtists" maxlength="200" placeholder="e.g. Jerry Clavier, Alex Hyper" />
            </label>
            <label>Track type
              <select v-model="editForm.type"><option value="mix">Mix</option><option value="single">Single</option></select>
            </label>
            <label>Visibility
              <select v-model="editForm.status"><option value="draft">Draft</option><option value="published">Public</option></select>
            </label>
            <div class="image-picker manage-fields__full">
              <span class="image-picker__preview" aria-hidden="true">
                <img v-if="artworkPreview || editing.artworkUrl" :src="artworkPreview || editing.artworkUrl" alt="" />
                <ImageIcon v-else :size="22" />
              </span>
              <div class="image-picker__body">
                <label class="button button--secondary image-picker__button">
                  <ImageIcon :size="16" /> Change cover artwork
                  <input
                    type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    @change="chooseArtwork($event.target as HTMLInputElement)"
                  />
                </label>
                <p class="image-picker__status" role="status">{{ editArtwork?.name ?? 'JPEG, PNG, or WebP up to 10 MB.' }}</p>
              </div>
            </div>
            <label class="manage-fields__full">Description <textarea v-model="editForm.description" rows="4" maxlength="3500"></textarea></label>
            <label class="field-check"><input v-model="editForm.allowDownload" type="checkbox" /> Allow downloads</label>
          </fieldset>
          <p v-if="editError" class="admin-error" role="alert">{{ editError }}</p>
          <div class="manage-actions">
            <button class="button button--primary" type="submit" :disabled="editSaving">{{ editSaving ? 'Saving…' : 'Save changes' }}</button>
            <button class="button button--secondary" type="button" :disabled="editSaving" @click="closeEdit">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
