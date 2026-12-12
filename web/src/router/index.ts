import { createRouter, createWebHistory } from 'vue-router'
import ArtistView from '../views/ArtistView.vue'
import TrackView from '../views/TrackView.vue'
import NotFoundView from '../views/NotFoundView.vue'
import { useAuth } from '../stores/auth'

async function requireAdmin() {
  if (!await useAuth().refresh()) return { name: 'login', replace: true }
}

async function redirectIfAuthenticated() {
  if (await useAuth().refresh()) return { name: 'settings', replace: true }
}

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'artist', component: ArtistView },
    { path: '/track/:slug', name: 'track', component: TrackView, props: true },
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue'), meta: { title: 'Admin login' }, beforeEnter: redirectIfAuthenticated },
    {
      path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue'),
      meta: { title: 'Settings' }, beforeEnter: requireAdmin,
    },
    { path: '/upload', name: 'upload', component: () => import('../views/UploadView.vue'), meta: { title: 'Upload' }, beforeEnter: requireAdmin },
    { path: '/library', name: 'library', component: () => import('../views/LibraryView.vue'), meta: { title: 'Library' }, beforeEnter: requireAdmin },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash && document.getElementById(to.hash.slice(1))) return { el: to.hash }
    if (to.path !== from.path) return { top: 0 }
  },
})
