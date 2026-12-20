import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { requestPersistentStorage } from './db/db'
import { ensureSettings } from './db/settings'
import { installViewportHeight } from './lib/viewport'
import './index.css'

// Service worker : met l'app en cache pour qu'elle marche hors connexion,
// et installe automatiquement les nouvelles versions.
registerSW({ immediate: true })

async function start() {
  installViewportHeight()
  await ensureSettings()
  void requestPersistentStorage()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )

  // Fait disparaître l'écran de démarrage en douceur.
  const splash = document.getElementById('splash')
  if (splash) {
    requestAnimationFrame(() => splash.classList.add('hide'))
    setTimeout(() => splash.remove(), 400)
  }
}

void start()
