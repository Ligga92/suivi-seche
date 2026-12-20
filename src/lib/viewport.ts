/**
 * Hauteur de l'app.
 *
 * Dans une app installée sur l'écran d'accueil iOS avec la barre d'état « black-translucent »,
 * la page s'étend derrière la barre d'état, mais iOS calcule 100dvh (et `fixed; bottom: 0`)
 * en retirant la hauteur de cette barre : les 62 px du haut sont alors perdus en bas,
 * et la barre d'onglets s'arrête trop haut.
 *
 * window.innerHeight, lui, donne la vraie hauteur visible. On la recopie dans la variable
 * CSS --app-h, utilisée par le cadre de l'app (.app-frame), et on la tient à jour.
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
let standalone = false

/** Mesure à l'instant T (appelée par l'écran Réglages pour le diagnostic). */
export function measureViewport(): ViewportInfo | null {
  if (!probe) return null
  const cs = getComputedStyle(probe)
  const h = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().height) : 0)
  return {
    standalone,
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

export function installViewportHeight(): void {
  standalone =
    matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

  // Élément invisible qui sert au diagnostic (marges d'écran, valeur réelle de 100dvh).
  probe = document.createElement('div')
  probe.style.cssText =
    'position:absolute;top:0;left:0;width:0;height:100dvh;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);box-sizing:content-box'
  document.body.appendChild(probe)

  const update = () => document.documentElement.style.setProperty('--app-h', `${window.innerHeight}px`)

  update()
  window.addEventListener('resize', update)
  window.addEventListener('orientationchange', () => setTimeout(update, 300))
}
