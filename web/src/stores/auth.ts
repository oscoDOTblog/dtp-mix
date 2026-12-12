import { defineStore } from 'pinia'
import { ref } from 'vue'

const unavailable = 'Admin sign-in is unavailable. Try again later.'

async function adminRequest(action: 'session' | 'login' | 'logout', password?: string) {
  const response = await fetch(`/api/auth/${action}`, {
    method: action === 'session' ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: password === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: password === undefined ? undefined : JSON.stringify({ password }),
  }).catch(() => { throw new Error(unavailable) })

  if (action === 'session' && response.status === 401) return false
  const data = await response.json().catch(() => { throw new Error(unavailable) })
  if (!response.ok) throw new Error(typeof data?.message === 'string' ? data.message : unavailable)
  if (typeof data?.authenticated !== 'boolean') throw new Error(unavailable)
  return data.authenticated as boolean
}

export const useAuth = defineStore('auth', () => {
  const authenticated = ref(false)
  const sessionError = ref(false)

  async function refresh() {
    sessionError.value = false
    try {
      authenticated.value = await adminRequest('session')
    } catch {
      authenticated.value = false
      sessionError.value = true
    }
    return authenticated.value
  }

  async function login(password: string) {
    sessionError.value = false
    authenticated.value = await adminRequest('login', password)
  }

  async function logout() {
    authenticated.value = await adminRequest('logout')
  }

  return { authenticated, sessionError, refresh, login, logout }
})
