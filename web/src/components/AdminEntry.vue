<script setup lang="ts">
import { Settings, UserRound } from '@lucide/vue'
import { useAuth } from '../stores/auth'

const auth = useAuth()
</script>

<template>
  <RouterLink
    class="icon-button theme-button"
    :to="{ name: auth.authenticated ? 'settings' : 'login' }"
    :aria-label="auth.authenticated ? 'Admin settings' : 'Admin login'"
  >
    <Settings v-if="auth.authenticated" :size="17" />
    <UserRound v-else :size="17" />
  </RouterLink>
</template>
