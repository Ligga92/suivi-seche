/**
 * Contournement d'un bug d'iOS (WebKit 313800) : dans une app installée sur l'écran d'accueil
 * avec la barre d'état « black-translucent », iOS donne à la page une hauteur trop courte
 * exactement de la hauteur de la barre d'état. Tout ce qui est collé en bas (barre d'onglets,
 * panneaux) s'arrête alors trop haut et laisse une bande noire.
 *
 * On mesure l'écart et, seulement s'il correspond à ce bug, on fixe la hauteur de l'app
 * à la vraie hauteur de l'écran via la variable CSS --app-h (sinon --app-h = 100dvh).
 */

export interface ViewportInfo {
  standalone: boolean
  innerHeight: number
  screenHeight: number
  insetTop: number
  insetBottom: number
  fixed: boolean
}

export let viewportInfo: ViewportInfo | null = null

export function installViewportFix(): void {
  const standalone =
    matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

  // Élément invisible qui sert à lire les valeurs env(safe-area-inset-*).
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'
  document.body.appendChild(probe)

  const update = () => {
    const cs = getComputedStyle(probe)
    const insetTop = parseFloat(cs.paddingTop) || 0
    const insetBottom = parseFloat(cs.paddingBottom) || 0
    const h = window.innerHeight
    const portrait = h >= window.innerWidth
    // Sur iPhone, screen.width/height ne tournent pas avec l'appareil : on prend le bon côté.
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height)
    const missing = full - h
    const fixed = standalone && insetTop > 0 && missing > 0 && Math.abs(missing - insetTop) <= 2
    document.documentElement.style.setProperty('--app-h', fixed ? `${full}px` : '100dvh')
    viewportInfo = { standalone, innerHeight: h, screenHeight: full, insetTop, insetBottom, fixed }
  }

  update()
  window.addEventListener('resize', update)
  window.addEventListener('orientationchange', () => setTimeout(update, 300))
}
