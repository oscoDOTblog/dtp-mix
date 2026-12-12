<script setup lang="ts">
import { ArrowLeft, LockKeyhole, LogOut } from '@lucide/vue'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../stores/auth'

const auth = useAuth()
const router = useRouter()
const pending = ref(false)
const error = ref('')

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
</script>

<template>
  <section class="admin-page" aria-labelledby="settings-title">
    <RouterLink class="back-link mono" :to="{ name: 'artist' }"><ArrowLeft :size="16" /> Artist page</RouterLink>
    <div class="admin-panel">
      <div class="eyebrow"><LockKeyhole :size="14" /> Administration</div>
      <h1 id="settings-title">Settings<span>.</span></h1>
      <p>You’re signed in as the site administrator.</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <button class="button button--secondary admin-signout" type="button" :disabled="pending" @click="signOut">
        <LogOut :size="16" /> {{ pending ? 'Signing out…' : 'Sign out' }}
      </button>
    </div>
  </section>
</template>
