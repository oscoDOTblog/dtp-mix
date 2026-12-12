<script setup lang="ts">
import { Check, Moon, Palette, Sun } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref, watchEffect } from 'vue'
import { useCatalog } from '../stores/catalog'

const palettes = [
  { id: 'default', label: 'Site default' },
  { id: 'mint', label: 'Mint' },
  { id: 'blue', label: 'Ice blue' },
  { id: 'violet', label: 'Violet' },
] as const

function stored(key: string) {
  try { return localStorage.getItem(`dtp-mix-${key}`) } catch { return null }
}

function remember(key: string, value: string) {
  try { localStorage.setItem(`dtp-mix-${key}`, value) } catch {}
}

const catalog = useCatalog()
const savedTheme = stored('theme')
const preference = ref(savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : undefined)
const accent = ref(palettes.find(({ id }) => id === stored('accent'))?.id ?? 'default')
const systemTheme = matchMedia('(prefers-color-scheme: light)')
const systemIsLight = ref(systemTheme.matches)
const picker = ref<HTMLDetailsElement>()
const trigger = ref<HTMLElement>()
const theme = computed(() => {
  const siteTheme = catalog.settings?.theme ?? 'dark'
  return preference.value ?? (siteTheme === 'system' ? (systemIsLight.value ? 'light' : 'dark') : siteTheme)
})

function updateSystemTheme(event: MediaQueryListEvent) {
  systemIsLight.value = event.matches
}

function closePicker(restoreFocus = false) {
  if (picker.value?.open) {
    if (restoreFocus) trigger.value?.focus()
    picker.value.open = false
  }
}

function dismissOutside(event: PointerEvent) {
  if (event.target instanceof Node && !picker.value?.contains(event.target)) closePicker()
}

onMounted(() => {
  systemTheme.addEventListener('change', updateSystemTheme)
  document.addEventListener('pointerdown', dismissOutside)
})
onUnmounted(() => {
  systemTheme.removeEventListener('change', updateSystemTheme)
  document.removeEventListener('pointerdown', dismissOutside)
})

watchEffect(() => {
  const root = document.documentElement
  root.dataset.theme = theme.value
  root.dataset.accent = accent.value
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.value === 'light' ? '#f6f1e8' : '#0d0d0e')
  const customAccent = catalog.settings?.accentColor
  if (customAccent && /^#[\da-f]{6}$/i.test(customAccent)) root.style.setProperty('--custom-accent', customAccent)
  else root.style.removeProperty('--custom-accent')
})

function toggleTheme() {
  preference.value = theme.value === 'dark' ? 'light' : 'dark'
  remember('theme', preference.value)
}

function setAccent(id: typeof accent.value) {
  accent.value = id
  remember('accent', id)
  closePicker(true)
}
</script>

<template>
  <div class="appearance">
    <button class="icon-button theme-button" type="button" :aria-label="`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`" @click="toggleTheme">
      <Sun v-if="theme === 'dark'" :size="17" /><Moon v-else :size="17" />
    </button>
    <details ref="picker" class="accent-picker" @keydown.esc.stop="closePicker(true)">
      <summary ref="trigger" class="icon-button theme-button" aria-label="Site color"><Palette :size="17" /></summary>
      <div class="accent-picker__panel" role="group" aria-label="Accent color">
        <p class="mono">Accent color</p>
        <button v-for="palette in palettes" :key="palette.id" class="accent-picker__option" type="button" :aria-pressed="accent === palette.id" @click="setAccent(palette.id)">
          <span class="accent-picker__swatch" :data-swatch="palette.id" aria-hidden="true"></span>
          {{ palette.label }}
          <Check v-if="accent === palette.id" :size="15" aria-hidden="true" />
        </button>
      </div>
    </details>
  </div>
</template>
