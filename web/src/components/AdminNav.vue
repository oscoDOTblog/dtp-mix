<template>
  <nav class="admin-nav" aria-label="Admin navigation">
    <RouterLink :to="{ name: 'settings' }">Settings</RouterLink>
    <RouterLink :to="{ name: 'library' }">Library</RouterLink>
    <RouterLink :to="{ name: 'upload' }">Upload</RouterLink>
    <RouterLink :to="{ name: 'artist' }">Artist page</RouterLink>
  </nav>
</template>
