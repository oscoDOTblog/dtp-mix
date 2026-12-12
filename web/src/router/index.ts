import { createRouter, createWebHistory } from 'vue-router'
import ArtistView from '../views/ArtistView.vue'
import TrackView from '../views/TrackView.vue'
import NotFoundView from '../views/NotFoundView.vue'
import { useAuth } from '../stores/auth'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'artist', component: ArtistView },
    { path: '/track/:slug', name: 'track', component: TrackView, props: true },
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue'), meta: { title: 'Admin login' } },
    {
      path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue'),
      meta: { title: 'Settings' },
      async beforeEnter() {
        if (!await useAuth().refresh()) return { name: 'login', replace: true }
      },
    },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash && document.getElementById(to.hash.slice(1))) return { el: to.hash }
    if (to.path !== from.path) return { top: 0 }
  },
})
