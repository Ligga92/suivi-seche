/**
 * Sauvegarde complète des données dans un fichier JSON, et restauration.
 * Les clés API (Claude, Gemini) ne sont jamais incluses (c'est un secret) : elle reste sur le téléphone.
 */
import { db } from '../db/db'
import type { ProgressPhoto, Settings } from '../db/types'
import { blobToBase64 } from './image'
import { todayKey } from './date'

const FORMAT = 'suivi-seche-backup'
const VERSION = 1

/** Tables exportées telles quelles (les photos sont traitées à part). */
const TABLES = ['settings', 'foods', 'entries', 'meals', 'recipes', 'days', 'weights', 'measurements', 'chat', 'reviews', 'plan', 'treats'] as const
type TableName = (typeof TABLES)[number] | 'photos'

type StoredPhoto = Omit<ProgressPhoto, 'blob'> & { type: string; data: string }

interface BackupFile {
  format: typeof FORMAT
  version: number
  exportedAt: string
  includesPhotos: boolean
  tables: Partial<Record<TableName, unknown[]>>
}

export async function buildBackup(includePhotos: boolean): Promise<Blob> {
  const tables: BackupFile['tables'] = {}
  for (const name of TABLES) tables[name] = await db.table(name).toArray()
  // Le secret ne part jamais dans le fichier.
  tables.settings = (tables.settings as Settings[]).map(({ geminiApiKey: _g, claudeApiKey: _c, ...s }) => s)
  if (includePhotos) {
    const photos = await db.photos.toArray()
    const out: StoredPhoto[] = []
    for (const { blob, ...p } of photos) out.push({ ...p, type: blob.type || 'image/jpeg', data: await blobToBase64(blob) })
    tables.photos = out
  }
  const file: BackupFile = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), includesPhotos: includePhotos, tables }
  return new Blob([JSON.stringify(file)], { type: 'application/json' })
}

/**
 * Exporte et propose le fichier : sur iPhone, la feuille de partage (« Enregistrer dans Fichiers »,
 * AirDrop, mail…), sinon un téléchargement classique. Renvoie false si l'utilisateur a annulé.
 */
export async function exportBackup(includePhotos: boolean): Promise<boolean> {
  const blob = await buildBackup(includePhotos)
  const name = `suivi-seche-${todayKey()}.json`
  const file = new File([blob], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
      throw e
    }
  } else {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  await markBackupDone()
  return true
}

async function markBackupDone() {
  const s = await db.settings.get('app')
  if (s) await db.settings.put({ ...s, lastBackupAt: Date.now() })
}

export interface BackupSummary {
  exportedAt: Date
  includesPhotos: boolean
  counts: { entries: number; foods: number; weights: number; photos: number }
  file: BackupFile
}

/** Lit et vérifie un fichier de sauvegarde (sans rien modifier). */
export async function readBackup(f: File): Promise<BackupSummary> {
  let file: BackupFile
  try {
    file = JSON.parse(await f.text())
  } catch {
    throw new Error('Ce fichier n’est pas une sauvegarde lisible (JSON invalide).')
  }
  if (file?.format !== FORMAT || typeof file.tables !== 'object') throw new Error('Ce fichier n’est pas une sauvegarde de Suivi Sèche.')
  if (file.version > VERSION) throw new Error('Sauvegarde faite avec une version plus récente de l’app : mets l’app à jour d’abord.')
  const n = (t: TableName) => (Array.isArray(file.tables[t]) ? file.tables[t]!.length : 0)
  return {
    exportedAt: new Date(file.exportedAt),
    includesPhotos: file.includesPhotos,
    counts: { entries: n('entries'), foods: n('foods'), weights: n('weights'), photos: n('photos') },
    file,
  }
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/**
 * Remplace toutes les données par celles de la sauvegarde.
 * Les clés API actuelles sont conservées. Si la sauvegarde n'a pas de photos, celles du téléphone sont gardées.
 */
export async function restoreBackup({ file }: BackupSummary): Promise<void> {
  const current = await db.settings.get('app')
  const photos = file.includesPhotos
    ? ((file.tables.photos ?? []) as StoredPhoto[]).map(({ type, data, ...p }) => ({ ...p, blob: base64ToBlob(data, type) }) as ProgressPhoto)
    : null
  await db.transaction('rw', db.tables, async () => {
    for (const name of TABLES) {
      const rows = file.tables[name]
      await db.table(name).clear()
      if (Array.isArray(rows) && rows.length) await db.table(name).bulkAdd(rows)
    }
    const s = await db.settings.get('app')
    if (s) await db.settings.put({ ...s, geminiApiKey: current?.geminiApiKey, claudeApiKey: current?.claudeApiKey })
    else if (current) await db.settings.put(current)
    if (photos) {
      await db.photos.clear()
      if (photos.length) await db.photos.bulkAdd(photos)
    }
  })
}

/** Jours depuis la dernière sauvegarde (undefined = jamais). */
export const daysSinceBackup = (lastBackupAt?: number) =>
  lastBackupAt ? Math.floor((Date.now() - lastBackupAt) / 86_400_000) : undefined

/**
 * Faut-il rappeler de sauvegarder ? Oui si la dernière sauvegarde a plus de 7 jours
 * (ou s'il n'y en a jamais eu alors que des données existent depuis plus de 7 jours).
 */
export async function backupReminderDue(): Promise<number | 'never' | false> {
  const s = await db.settings.get('app')
  const days = daysSinceBackup(s?.lastBackupAt)
  if (days !== undefined) return days > 7 ? days : false
  const first = await db.entries.orderBy('date').first()
  if (!first) return false
  const age = Math.floor((Date.now() - new Date(first.date).getTime()) / 86_400_000)
  return age > 7 ? 'never' : false
}
