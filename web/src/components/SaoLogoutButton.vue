<script setup lang="ts">
// Sword Art Online style menu row: circular glyph badge, skewed label,
// and a pointer tip like the floating option panel in episode 1.
defineProps<{ pending?: boolean }>()
defineEmits<{ press: [] }>()
</script>

<template>
  <button class="logout-sao" type="button" :disabled="pending" @click="$emit('press')">
    <span class="logout-sao__tip" aria-hidden="true"></span>
    <span class="logout-sao__badge" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10.5 4.5h6a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6" />
        <path d="M14.5 12H4.5" />
        <path d="M8.5 8l-4 4 4 4" />
      </svg>
    </span>
    <span class="logout-sao__label mono">{{ pending ? 'Logging out…' : 'Log out' }}</span>
  </button>
</template>
