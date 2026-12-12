<script setup lang="ts">
import { Image as ImageIcon, LoaderCircle } from '@lucide/vue'
import { ref } from 'vue'
import { validateImageFile } from '../api/audio-upload'

const props = withDefaults(defineProps<{
  label: string
  url?: string
  upload: (file: File, contentType: string) => Promise<string>
  hint?: string
}>(), { hint: 'JPEG, PNG, or WebP up to 10 MB.' })

const emit = defineEmits<{ 'update:url': [url: string] }>()
const pending = ref(false)
const error = ref('')
const ready = ref(false)

async function choose(candidate?: File) {
  if (!candidate || pending.value) return
  error.value = ''
  ready.value = false
  const invalid = validateImageFile(candidate)
  if (invalid) {
    error.value = invalid
    return
  }
  const contentType = ['image/jpeg', 'image/png', 'image/webp'].includes(candidate.type)
    ? candidate.type
    : `image/${candidate.name.toLowerCase().endsWith('.png') ? 'png' : candidate.name.toLowerCase().endsWith('.webp') ? 'webp' : 'jpeg'}`
  pending.value = true
  try {
    const url = await props.upload(candidate, contentType)
    ready.value = true
    emit('update:url', url)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'The image could not be uploaded.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="image-picker">
    <span class="image-picker__preview" aria-hidden="true">
      <img v-if="url" :src="url" alt="" />
      <ImageIcon v-else :size="22" />
    </span>
    <div class="image-picker__body">
      <label class="mono">{{ label }}</label>
      <label class="button button--secondary image-picker__button">
        <LoaderCircle v-if="pending" :size="16" class="spin" />
        <ImageIcon v-else :size="16" />
        {{ url ? 'Replace image' : 'Choose image' }}
        <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" :disabled="pending" @change="choose(($event.target as HTMLInputElement).files?.[0]); ($event.target as HTMLInputElement).value = ''" />
      </label>
      <p class="image-picker__status" role="status">{{ ready ? 'Image ready — remember to save.' : hint }}</p>
      <p v-if="error" class="image-picker__error" role="alert">{{ error }}</p>
    </div>
  </div>
</template>
