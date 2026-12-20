/** Petit message temporaire en bas de l'écran (« Supprimé · Annuler »). */
import { useSyncExternalStore } from 'react'

export interface ToastData {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

let current: ToastData | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function showToast(text: string, action?: ToastData['action'], ms = 4000) {
  current = { id: Date.now(), text, action }
  clearTimeout(timer)
  timer = setTimeout(hideToast, ms)
  emit()
}

export function hideToast() {
  current = null
  emit()
}

export function useToast(): ToastData | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  )
}
