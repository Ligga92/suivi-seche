/** Poids, mensurations et photos de progression. Tout reste sur le téléphone. */
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { DayKey, Measurement, PhotoPose, ProgressPhoto, Weight } from './types'

/** Toutes les pesées, de la plus ancienne à la plus récente. */
export const useWeights = () => useLiveQuery(() => db.weights.orderBy('date').toArray(), [])

/** Une seule pesée par jour : une nouvelle valeur remplace l'ancienne. */
export async function saveWeight(date: DayKey, kg: number, replaceId?: number): Promise<void> {
  await db.transaction('rw', db.weights, async () => {
    if (replaceId !== undefined) await db.weights.delete(replaceId)
    const existing = await db.weights.where('date').equals(date).first()
    if (existing) await db.weights.update(existing.id!, { kg })
    else await db.weights.add({ date, kg })
  })
}

export async function deleteWeight(id: number): Promise<Weight | undefined> {
  const w = await db.weights.get(id)
  await db.weights.delete(id)
  return w
}

export const useMeasurements = () => useLiveQuery(() => db.measurements.orderBy('date').toArray(), [])

export type MeasureKey = 'waistCm' | 'hipsCm' | 'chestCm' | 'armCm' | 'thighCm'

export const MEASURES: Array<{ key: MeasureKey; label: string }> = [
  { key: 'waistCm', label: 'Taille (nombril)' },
  { key: 'hipsCm', label: 'Hanches' },
  { key: 'chestCm', label: 'Poitrine' },
  { key: 'armCm', label: 'Bras contracté' },
  { key: 'thighCm', label: 'Cuisse' },
]

export async function saveMeasurement(m: Measurement): Promise<void> {
  if (m.id !== undefined) await db.measurements.put(m)
  else await db.measurements.add(m)
}

export const deleteMeasurement = (id: number) => db.measurements.delete(id)

/** Toutes les photos, de la plus ancienne à la plus récente (les images sont des Blob). */
export const usePhotos = () => useLiveQuery(() => db.photos.orderBy('date').toArray(), [])

export async function addPhoto(date: DayKey, pose: PhotoPose, blob: Blob): Promise<number> {
  return (await db.photos.add({ date, pose, blob, createdAt: Date.now() }))!
}

export const deletePhoto = (id: number) => db.photos.delete(id)
export const restorePhoto = (p: ProgressPhoto) => db.photos.put(p)

export const POSES: Array<{ value: PhotoPose; label: string }> = [
  { value: 'face', label: 'Face' },
  { value: 'profil', label: 'Profil' },
  { value: 'dos', label: 'Dos' },
]
