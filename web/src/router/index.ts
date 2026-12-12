import { createRouter, createWebHistory } from 'vue-router'
import ArtistView from '../views/ArtistView.vue'
import TrackView from '../views/TrackView.vue'
import NotFoundView from '../views/NotFoundView.vue'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'artist', component: ArtistView },
    { path: '/track/:slug', name: 'track', component: TrackView, props: true },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash && document.getElementById(to.hash.slice(1))) return { el: to.hash }
    if (to.path !== from.path) return { top: 0 }
  },
})
