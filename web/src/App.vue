<script setup lang="ts">
import { onMounted, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useCatalog } from './stores/catalog'
import { useAuth } from './stores/auth'
import BrandMark from './components/BrandMark.vue'
import PlayerBar from './components/PlayerBar.vue'
import AppearanceControls from './components/AppearanceControls.vue'
import AdminEntry from './components/AdminEntry.vue'

const catalog = useCatalog()
const auth = useAuth()
const route = useRoute()
const pageTitle = ref('')
function setPageTitle(title: string) {
  pageTitle.value = title
}

onMounted(() => {
  void catalog.loadProfile()
  void catalog.loadTracks()
  void catalog.loadSettings()
  void auth.refresh()
})

watch(() => route.path, () => { pageTitle.value = '' }, { flush: 'sync' })
watchEffect(() => {
  const settings = catalog.settings
  const siteTitle = settings?.siteTitle ?? 'DTP Mix'
  const title = pageTitle.value || route.meta.title
  document.title = title ? `${title} · ${siteTitle}` : siteTitle
  if (settings) document.querySelector('meta[name="description"]')?.setAttribute('content', settings.siteDescription)
})
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="masthead">
    <div class="frame masthead__inner">
      <RouterLink class="brand" :to="{ name: 'artist' }" aria-label="DTP Mix home">
        <BrandMark />
        <span>DTP<span class="brand__divider">/</span>MIX</span>
      </RouterLink>
      <nav class="masthead__nav" aria-label="Main navigation">
        <RouterLink class="masthead__archive mono" :to="{ name: 'artist', hash: '#tracks' }"><span></span>Track archive</RouterLink>
        <AppearanceControls />
        <AdminEntry />
      </nav>
    </div>
  </header>
  <main id="main" class="frame" tabindex="-1">
    <RouterView v-slot="{ Component }">
      <component :is="Component" v-on="route.name === 'track' ? { pageTitle: setPageTitle } : {}" />
    </RouterView>
  </main>
  <PlayerBar />
</template>
