import { useSyncExternalStore } from 'react'

/**
 * The installable app: registers the service worker (production builds only),
 * and tells the page when a new version is waiting and whether the device is
 * offline.
 */

let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        const watch = (sw: ServiceWorker | null) => {
          if (!sw) return
          sw.addEventListener('statechange', () => {
            // A new version installed while an older one runs this page: offer it. The very first
            // install activates at once, so it is never left waiting and never offered.
            if (sw.state === 'installed' && reg.waiting === sw && navigator.serviceWorker.controller) {
              waiting = sw
              emit()
            }
          })
        }
        if (reg.waiting && navigator.serviceWorker.controller) {
          waiting = reg.waiting
          emit()
        }
        watch(reg.installing)
        reg.addEventListener('updatefound', () => watch(reg.installing))
        // Look for a new version now and then while the app stays open.
        window.setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000)
      })
      .catch(() => {
        /* no offline support in this browser: the site still works */
      })
    let reloaded = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || !waiting) return
      reloaded = true
      window.location.reload()
    })
  })
}

/** Load the waiting version: the worker takes over, and the page reloads on controllerchange. */
export function applyUpdate() {
  waiting?.postMessage('skip-waiting')
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(subscribe, () => waiting !== null, () => false)
}

const subscribeNet = (l: () => void) => {
  window.addEventListener('online', l)
  window.addEventListener('offline', l)
  return () => {
    window.removeEventListener('online', l)
    window.removeEventListener('offline', l)
  }
}

/** True when the browser says there is no network. */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribeNet, () => !navigator.onLine, () => false)
}
