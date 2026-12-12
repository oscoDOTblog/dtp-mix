<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue'
import { onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useCatalog } from './stores/catalog'
import BrandMark from './components/BrandMark.vue'
import PlayerBar from './components/PlayerBar.vue'

const catalog = useCatalog()
const route = useRoute()
const pageTitle = ref('')
const preference = ref<'light' | 'dark'>()
const systemTheme = matchMedia('(prefers-color-scheme: light)')
const theme = ref<'light' | 'dark'>('dark')
const systemIsLight = ref(systemTheme.matches)

function setPageTitle(title: string) {
  pageTitle.value = title
}

try {
  const saved = localStorage.getItem('dtp-mix-theme')
  if (saved === 'light' || saved === 'dark') preference.value = saved
} catch {
  // The theme switch also works without local storage.
}

function updateSystemTheme(event: MediaQueryListEvent) {
  systemIsLight.value = event.matches
}

onMounted(() => {
  systemTheme.addEventListener('change', updateSystemTheme)
  void catalog.loadProfile()
  void catalog.loadTracks()
  void catalog.loadSettings()
})
onUnmounted(() => systemTheme.removeEventListener('change', updateSystemTheme))

function toggleTheme() {
  preference.value = theme.value === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem('dtp-mix-theme', preference.value) } catch {}
}

watch(() => route.path, () => { pageTitle.value = '' }, { flush: 'sync' })
watchEffect(() => {
  const settings = catalog.settings
  const siteTheme = settings?.theme ?? 'dark'
  theme.value = preference.value ?? (siteTheme === 'system' ? (systemIsLight.value ? 'light' : 'dark') : siteTheme)
  const root = document.documentElement
  root.dataset.theme = theme.value
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.value === 'light' ? '#f6f1e8' : '#0d0d0e')
  const accent = settings?.accentColor
  if (accent && /^#[\da-f]{6}$/i.test(accent)) root.style.setProperty('--custom-accent', accent)
  else root.style.removeProperty('--custom-accent')
  const siteTitle = settings?.siteTitle ?? 'DTP Mix'
  document.title = pageTitle.value ? `${pageTitle.value} · ${siteTitle}` : siteTitle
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
        <button class="icon-button theme-button" type="button" :aria-label="`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`" @click="toggleTheme">
          <Sun v-if="theme === 'dark'" :size="17" /><Moon v-else :size="17" />
        </button>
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
