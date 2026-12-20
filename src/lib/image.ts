/** Photos : redimensionnement et compression JPEG dans le navigateur. */

/**
 * Réduit une photo (côté le plus long ≤ maxSide) et la convertit en JPEG.
 * L'orientation de l'appareil photo est respectée (photos iPhone prises en portrait).
 */
export async function compressImage(file: Blob, maxSide = 1400, quality = 0.82): Promise<Blob> {
  const src = await loadImage(file)
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height))
  const w = Math.round(src.width * scale)
  const h = Math.round(src.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(src.image, 0, 0, w, h)
  src.release()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Compression impossible'))), 'image/jpeg', quality),
  )
}

type Loaded = { image: CanvasImageSource; width: number; height: number; release: () => void }

/** Décode l'image en respectant l'orientation EXIF, avec une solution de secours pour Safari. */
async function loadImage(file: Blob): Promise<Loaded> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { image: b, width: b.width, height: b.height, release: () => b.close() }
  } catch {
    // Secours : un <img> applique toujours l'orientation EXIF.
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.src = url
    await img.decode()
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) }
  }
}

/** Blob → texte base64 (sans le préfixe « data:… »), pour l'envoyer à Gemini. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}
