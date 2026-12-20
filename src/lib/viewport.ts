/**
 * Diagnostic d'affichage (ligne « Écran » des Réglages) : hauteurs réelles et marges d'écran.
 * Ne modifie rien à la mise en page.
 */

export interface ViewportInfo {
  standalone: boolean
  innerHeight: number
  dvh: number
  insetTop: number
  insetBottom: number
  /** Hauteurs réelles (getBoundingClientRect) de html, body, #root et du cadre de l'app. */
  html: number
  body: number
  root: number
  frame: number
}

let probe: HTMLDivElement | null = null

/** Crée l'élément invisible qui sert à lire 100dvh et env(safe-area-inset-*). */
export function installViewportProbe(): void {
  probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;top:0;left:0;width:0;height:100dvh;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);box-sizing:content-box'
  document.body.appendChild(probe)
}

/** Mesure à l'instant T. */
export function measureViewport(): ViewportInfo | null {
  if (!probe) return null
  const cs = getComputedStyle(probe)
  const h = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().height) : 0)
  return {
    standalone:
      matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    innerHeight: window.innerHeight,
    dvh: Math.round(parseFloat(cs.height)),
    insetTop: parseFloat(cs.paddingTop) || 0,
    insetBottom: parseFloat(cs.paddingBottom) || 0,
    html: h(document.documentElement),
    body: h(document.body),
    root: h(document.getElementById('root')),
    frame: h(document.querySelector('[data-app-frame]')),
  }
}
