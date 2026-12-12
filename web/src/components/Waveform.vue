<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { formatDuration } from '../format'

const props = withDefaults(defineProps<{
  title: string
  url?: string
  duration: number
  position?: number
  interactive?: boolean
  mirrored?: boolean
}>(), { position: 0, interactive: false })
const emit = defineEmits<{ seek: [seconds: number] }>()
const peaks = ref<number[]>([])
const progress = computed(() => props.duration > 0 ? Math.min(1, props.position / props.duration) : 0)
const bars = computed(() => {
  const samples = peaks.value
  const step = Math.max(1, Math.ceil(samples.length / (props.mirrored ? 180 : 96)))
  return samples.filter((_, index) => index % step === 0).map((peak) => Math.max(0.05, Math.min(1, peak)))
})

watch(() => props.url, async (url, _, onCleanup) => {
  peaks.value = []
  if (!url) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) return
    const data: unknown = await response.json()
    if (!controller.signal.aborted && Array.isArray(data)) {
      peaks.value = data.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
    }
  } catch {
    // Seeking still works with a plain timeline if waveform data is unavailable.
  }
}, { immediate: true })
</script>

<template>
  <div class="wave" :class="{ 'wave--interactive': interactive && duration > 0, 'wave--mirrored': mirrored }">
    <svg v-if="bars.length" :viewBox="`0 0 ${bars.length * 4} ${mirrored ? 64 : 44}`" preserveAspectRatio="none" aria-hidden="true">
      <g
        v-for="(peak, index) in bars" :key="index"
        :class="{ 'wave__played': index / bars.length < progress }"
      >
        <template v-if="mirrored">
          <rect :x="index * 4" :y="44 - peak * 42" width="3" :height="peak * 42" />
          <rect class="wave__reflection" :x="index * 4" y="45" width="3" :height="peak * 17" />
        </template>
        <rect v-else :x="index * 4" :y="22 - peak * 20" width="2" :height="peak * 40" />
      </g>
    </svg>
    <div v-else class="wave__line" aria-hidden="true"><span :style="{ width: `${progress * 100}%` }" /></div>
    <input
      v-if="interactive && duration > 0"
      type="range" min="0" :max="duration" step="0.1"
      :value="Math.min(position, duration)"
      :aria-label="`Seek in ${title}`"
      :aria-valuetext="`${formatDuration(position)} of ${formatDuration(duration)}`"
      @input="emit('seek', Number(($event.target as HTMLInputElement).value))"
    />
  </div>
</template>
