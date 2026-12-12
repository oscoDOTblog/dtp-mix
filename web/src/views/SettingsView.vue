<script setup lang="ts">
import { LockKeyhole, LogOut, Plus, X } from '@lucide/vue'
import { onMounted, ref } from 'vue'
import type { ArtistProfile, PublicSiteSettings } from '@dtp-mix/shared'
import { useRouter } from 'vue-router'
import { admin } from '../api/admin'
import { sendFile } from '../api/audio-upload'
import AdminNav from '../components/AdminNav.vue'
import ImagePicker from '../components/ImagePicker.vue'
import { useAuth } from '../stores/auth'
import { useCatalog } from '../stores/catalog'

const auth = useAuth()
const catalog = useCatalog()
const router = useRouter()
const pending = ref(false)
const error = ref('')
const loadError = ref('')
const profile = ref<ArtistProfile>()
const settings = ref<PublicSiteSettings>()
const profileSaving = ref(false)
const settingsSaving = ref(false)
const profileFeedback = ref({ message: '', error: false })
const settingsFeedback = ref({ message: '', error: false })

async function load() {
  loadError.value = ''
  try {
    const [artist, appearance] = await Promise.all([admin.adminProfile(), admin.adminSettings()])
    profile.value = artist
    settings.value = appearance
  } catch (cause) {
    loadError.value = cause instanceof Error ? cause.message : 'Settings could not be loaded.'
  }
}

async function saveProfile() {
  if (!profile.value || profileSaving.value) return
  profileSaving.value = true
  profileFeedback.value = { message: '', error: false }
  try {
    profile.value = await admin.saveProfile(profile.value)
    catalog.profile = profile.value
    profileFeedback.value.message = 'Artist profile saved.'
  } catch (cause) {
    profileFeedback.value = { message: cause instanceof Error ? cause.message : 'Profile could not be saved.', error: true }
  } finally {
    profileSaving.value = false
  }
}

async function saveSettings() {
  if (!settings.value || settingsSaving.value) return
  settingsSaving.value = true
  settingsFeedback.value = { message: '', error: false }
  try {
    settings.value = await admin.saveSettings(settings.value)
    catalog.settings = settings.value
    settingsFeedback.value.message = 'Website settings saved.'
  } catch (cause) {
    settingsFeedback.value = { message: cause instanceof Error ? cause.message : 'Settings could not be saved.', error: true }
  } finally {
    settingsSaving.value = false
  }
}

async function signOut() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await auth.logout()
    await router.replace({ name: 'artist' })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Sign-out failed.'
  } finally {
    pending.value = false
  }
}

function uploadArtistImage(purpose: 'profile' | 'banner') {
  return async (file: File, contentType: string) => {
    const grant = await admin.imageGrant(file.size, contentType)
    const controller = new AbortController()
    try {
      await sendFile(grant.target, file, contentType, controller.signal, () => undefined)
      const { url } = await admin.imageComplete(grant.id, purpose)
      return url
    } finally {
      controller.abort()
    }
  }
}
onMounted(load)
</script>

<template>
  <section class="manage-page" aria-labelledby="settings-title">
    <AdminNav />
    <div class="admin-panel">
      <header class="manage-header">
        <div>
          <div class="eyebrow"><LockKeyhole :size="14" /> Administration</div>
          <h1 id="settings-title">Settings<span>.</span></h1>
        </div>
        <button class="button button--danger" type="button" :disabled="pending" @click="signOut">
          <LogOut :size="16" /> {{ pending ? 'Logging out…' : 'Log out' }}
        </button>
      </header>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <template v-if="loadError">
        <p class="admin-error" role="alert">{{ loadError }}</p>
        <button class="button button--secondary" type="button" @click="load">Try again</button>
      </template>
      <p v-else-if="!profile || !settings" role="status">Loading settings…</p>
      <template v-else>
        <form class="admin-form manage-section" @submit.prevent="saveProfile">
          <h2>Artist profile</h2>
          <fieldset class="manage-fields" :disabled="profileSaving || pending">
            <label>Artist name <input v-model="profile.artistName" required maxlength="80" /></label>
            <label>Location <input v-model="profile.location" maxlength="100" /></label>
            <label class="manage-fields__full">Biography <textarea v-model="profile.bio" rows="4" maxlength="1500"></textarea></label>
            <ImagePicker
              class="manage-fields__full" label="Profile picture"
              :url="profile.profileImageUrl" :upload="uploadArtistImage('profile')"
              @update:url="profile.profileImageUrl = $event"
            />
            <ImagePicker
              class="manage-fields__full" label="Banner image"
              :url="profile.bannerImageUrl" :upload="uploadArtistImage('banner')"
              @update:url="profile.bannerImageUrl = $event"
            />
            <div v-for="(link, index) in profile.links" :key="index" class="manage-link manage-fields__full">
              <label>Link {{ index + 1 }} label <input v-model="link.label" required maxlength="50" /></label>
              <label>Link {{ index + 1 }} URL <input v-model="link.url" type="url" required maxlength="512" /></label>
              <button class="icon-button" type="button" :aria-label="`Remove link ${index + 1}`" @click="profile.links.splice(index, 1)"><X :size="16" /></button>
            </div>
            <button class="button button--secondary" type="button" :disabled="profile.links.length >= 8" @click="profile.links.push({ label: '', url: '' })">
              <Plus :size="16" /> Add link
            </button>
          </fieldset>
          <p v-if="profileFeedback.message" :role="profileFeedback.error ? 'alert' : 'status'" :class="{ 'admin-error': profileFeedback.error }">{{ profileFeedback.message }}</p>
          <button class="button button--primary" type="submit" :disabled="profileSaving || pending">Save profile</button>
        </form>
        <form class="admin-form manage-section" @submit.prevent="saveSettings">
          <h2>Website settings</h2>
          <fieldset class="manage-fields" :disabled="settingsSaving || pending">
            <label>Site title <input v-model="settings.siteTitle" required maxlength="120" /></label>
            <label class="manage-fields__full">Site description <textarea v-model="settings.siteDescription" rows="3" maxlength="320"></textarea></label>
            <label>Theme <select v-model="settings.theme"><option>dark</option><option>light</option><option>system</option></select></label>
            <label>Accent color <input v-model="settings.accentColor" maxlength="7" placeholder="#F3B75C" /></label>
            <label class="field-check"><input v-model="settings.showGenre" type="checkbox" /> Show genre</label>
            <label class="field-check"><input v-model="settings.showUploadDate" type="checkbox" /> Show upload date</label>
          </fieldset>
          <p v-if="settingsFeedback.message" :role="settingsFeedback.error ? 'alert' : 'status'" :class="{ 'admin-error': settingsFeedback.error }">{{ settingsFeedback.message }}</p>
          <button class="button button--primary" type="submit" :disabled="settingsSaving || pending">Save website settings</button>
        </form>
      </template>
    </div>
  </section>
</template>
