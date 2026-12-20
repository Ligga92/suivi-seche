/**
 * Génère toutes les images de l'app à partir d'un seul dessin SVG :
 * icônes (180 / 192 / 512 / maskable), favicon SVG et écrans de démarrage iPhone.
 * Lancer : npm run icons
 */
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, writeFileSync } from 'node:fs'

const BG = '#0B0B0C'

/** Le motif (anneau + flèche), dessiné dans une boîte 1024×1024, mis à l'échelle `s` autour du centre. */
function glyph(s = 1): string {
  const r = 300
  const c = 2 * Math.PI * r
  return `
  <g transform="translate(512 512) scale(${s}) translate(-512 -512)">
    <circle cx="512" cy="512" r="${r}" fill="none" stroke="#232326" stroke-width="96"/>
    <circle cx="512" cy="512" r="${r}" fill="none" stroke="url(#g)" stroke-width="96"
      stroke-linecap="round" stroke-dasharray="${(c * 0.75).toFixed(1)} ${c.toFixed(1)}"
      transform="rotate(-90 512 512)"/>
    <path d="M512 404 V612 M436 536 L512 612 L588 536" fill="none" stroke="#FFFFFF"
      stroke-width="60" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`
}

const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#FF8A4C"/><stop offset="1" stop-color="#FF3B2F"/></linearGradient></defs>`

const svg = (inner: string, opts: { rx?: number; w?: number; h?: number } = {}) => {
  const w = opts.w ?? 1024
  const h = opts.h ?? 1024
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs}
  <rect width="${w}" height="${h}" rx="${opts.rx ?? 0}" fill="${BG}"/>${inner}</svg>`
}

function png(svgText: string, width: number): Buffer {
  return new Resvg(svgText, { fitTo: { mode: 'width', value: width } }).render().asPng()
}

mkdirSync('public/icons', { recursive: true })
mkdirSync('public/splash', { recursive: true })

// iOS arrondit lui-même les coins : on fournit un carré plein.
const square = svg(glyph(1))
writeFileSync('public/icons/apple-touch-icon.png', png(square, 180))
writeFileSync('public/icons/icon-192.png', png(square, 192))
writeFileSync('public/icons/icon-512.png', png(square, 512))
// « Maskable » (Android) : le motif doit tenir dans la zone sûre centrale (80 %).
writeFileSync('public/icons/icon-maskable-512.png', png(svg(glyph(0.72)), 512))
// Favicon pour l'onglet du navigateur sur PC, coins arrondis.
writeFileSync('public/icons/icon.svg', svg(glyph(1), { rx: 230 }))

// Écrans de démarrage iOS (tailles physiques en pixels des iPhone récents).
export const SPLASHES: Array<[w: number, h: number, dw: number, dh: number, dpr: number]> = [
  [1320, 2868, 440, 956, 3], // 16 Pro Max, 17 Pro Max
  [1206, 2622, 402, 874, 3], // 16 Pro, 17, 17 Pro
  [1290, 2796, 430, 932, 3], // 14 Pro Max, 15 Plus / Pro Max, 16 Plus
  [1179, 2556, 393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [1284, 2778, 428, 926, 3], // 12/13 Pro Max, 14 Plus
  [1170, 2532, 390, 844, 3], // 12, 13, 14
  [1125, 2436, 375, 812, 3], // X, XS, 11 Pro
  [1080, 2340, 360, 780, 3], // 12 mini, 13 mini
  [1242, 2688, 414, 896, 3], // XS Max, 11 Pro Max
  [828, 1792, 414, 896, 2], // XR, 11
  [750, 1334, 375, 667, 2], // SE
]
for (const [w, h] of SPLASHES) {
  const size = w * 0.28 // motif ≈ 28 % de la largeur
  const inner = `<g transform="translate(${(w - size) / 2} ${(h - size) / 2}) scale(${size / 1024})">${glyph(1)}</g>`
  writeFileSync(`public/splash/splash-${w}x${h}.png`, png(svg(inner, { w, h }), w))
}

// Balises <link> à coller dans index.html (affichées dans la console).
console.log(
  SPLASHES.map(
    ([w, h, dw, dh, dpr]) =>
      `    <link rel="apple-touch-startup-image" href="/splash/splash-${w}x${h}.png" media="(device-width: ${dw}px) and (device-height: ${dh}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" />`,
  ).join('\n'),
)
