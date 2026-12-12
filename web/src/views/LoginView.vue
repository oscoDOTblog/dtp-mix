<script setup lang="ts">
import { ArrowLeft, LockKeyhole } from '@lucide/vue'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth } from '../stores/auth'

const router = useRouter()
const auth = useAuth()
const password = ref('')
const pending = ref(false)
const error = ref('')

async function signIn() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    await auth.login(password.value)
    password.value = ''
    await router.replace({ name: 'settings' })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Sign-in failed.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="admin-page" aria-labelledby="login-title">
    <RouterLink class="back-link mono" :to="{ name: 'artist' }"><ArrowLeft :size="16" /> Artist page</RouterLink>
    <div class="admin-panel">
      <div class="eyebrow"><LockKeyhole :size="14" /> Private access</div>
      <h1 id="login-title">Admin login<span>.</span></h1>
      <p>Sign in to manage DTP Mix.</p>
      <form class="admin-form" @submit.prevent="signIn">
        <label for="admin-password">Admin password</label>
        <input id="admin-password" v-model="password" type="password" autocomplete="current-password" required maxlength="256" :disabled="pending" />
        <p v-if="error || auth.sessionError" class="admin-error" role="alert">{{ error || 'The admin service is unavailable. Try again later.' }}</p>
        <button type="submit" class="button button--primary" :disabled="pending">{{ pending ? 'Signing in…' : 'Sign in' }}</button>
      </form>
    </div>
  </section>
</template>
