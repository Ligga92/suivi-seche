import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { longDate } from '../../components/charts'
import { FormField, parseNum, showNum } from '../../components/FormField'
import { IconCamera } from '../../components/icons'
import { addPhoto, MEASURES, POSES, saveMeasurement } from '../../db/body'
import { db } from '../../db/db'
import { DEFAULT_SETTINGS, useSettings } from '../../db/settings'
import type { Measurement, PhotoPose, ProgressPhoto } from '../../db/types'
import { addDays, todayKey } from '../../lib/date'
import { daysBetween } from '../../lib/stats'
import { fmt1 } from '../../lib/format'
import { compressImage } from '../../lib/image'
import { SideBySide, useBlobUrl } from './PhotoSection'

const EVERY = 28

/** Carte du Journal : 4 semaines après les dernières photos, proposer la nouvelle série. */
export function PhotoReminderCard() {
  const { photoReminderSnooze } = useSettings()
  const last = useLiveQuery(() => db.photos.orderBy('date').last(), [])
  const [open, setOpen] = useState(false)
  const today = todayKey()
  if (!last) return null
  const since = daysBetween(last.date, today)
  if ((since < EVERY || (photoReminderSnooze && photoReminderSnooze > today)) && !open) return null

  const snooze = async () => {
    const s = (await db.settings.get('app')) ?? DEFAULT_SETTINGS
    await db.settings.put({ ...s, photoReminderSnooze: addDays(today, 3) })
  }
  return (
    <div className="rounded-2xl bg-card p-4">
      <p className="text-[17px] font-semibold">📸 Photos et mensurations</p>
      <p className="mt-1 text-[14px] leading-snug text-muted">
        {Math.round(since / 7)} semaines depuis ta dernière série ({longDate(last.date)}). Refais face, profil, dos et tes mesures : c'est là qu'on voit les vrais progrès.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button onClick={() => setOpen(true)} className="pressable min-h-11 rounded-xl bg-accent text-[15px] font-semibold text-white">Faire la série</button>
        <button onClick={snooze} className="pressable min-h-11 rounded-xl bg-white/8 text-[15px] font-medium text-muted">Plus tard</button>
      </div>
      <PhotoSeriesSheet open={open} onClose={() => setOpen(false)} />
    </div>
  )
}

/** Nouvelle série : 3 poses + mensurations, puis comparatif avec la série précédente. */
export function PhotoSeriesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [files, setFiles] = useState<Partial<Record<PhotoPose, File>>>({})
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<{ date: string; prevPhotos: ProgressPhoto[]; newPhotos: ProgressPhoto[]; prevM?: Measurement; newM?: Measurement } | null>(null)
  const lastM = useLiveQuery(() => db.measurements.orderBy('date').last(), [])

  useEffect(() => { if (open) { setFiles({}); setValues({}); setResult(null); setSaving(false) } }, [open])

  const save = async () => {
    setSaving(true)
    const date = todayKey()
    const before = await db.photos.where('date').below(date).toArray()
    // Série précédente : pour chaque pose, la photo la plus récente avant aujourd'hui.
    const prevPhotos = POSES.map((p) => before.filter((x) => x.pose === p.value).sort((a, b) => a.date.localeCompare(b.date)).at(-1)).filter((x): x is ProgressPhoto => !!x)
    const prevM = await db.measurements.where('date').below(date).last()
    for (const p of POSES) {
      const f = files[p.value]
      if (f) await addPhoto(date, p.value, await compressImage(f))
    }
    const m: Measurement = { date }
    let any = false
    for (const { key } of MEASURES) {
      const v = parseNum(values[key] ?? '')
      if (v !== undefined && v > 0) { m[key] = v; any = true }
    }
    if (any) await saveMeasurement(m)
    const newPhotos = await db.photos.where('date').equals(date).toArray()
    setResult({ date, prevPhotos, newPhotos, prevM, newM: any ? m : undefined })
    setSaving(false)
  }

  const count = Object.keys(files).length
  return (
    <BottomSheet open={open} onClose={onClose} title={result ? 'Avant / après' : 'Nouvelle série'} height="92dvh">
      <div className="pt-1 pb-2">
        {!result ? (
          <>
            <p className="mb-2 text-[13px] leading-snug text-muted">Même lumière, même endroit, même heure que la dernière fois si possible.</p>
            <div className="grid grid-cols-3 gap-2">
              {POSES.map((p) => <PoseSlot key={p.value} label={p.label} file={files[p.value]} onPick={(f) => setFiles((x) => ({ ...x, [p.value]: f }))} />)}
            </div>
            <p className="mt-5 mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Mensurations (cm)</p>
            <div className="overflow-hidden rounded-xl bg-card2">
              {MEASURES.map(({ key, label }, i) => (
                <FormField
                  key={key}
                  label={label}
                  unit="cm"
                  value={values[key] ?? ''}
                  placeholder={lastM?.[key] !== undefined ? showNum(lastM[key]) : '0'}
                  onChange={(v) => setValues((x) => ({ ...x, [key]: v }))}
                  last={i === MEASURES.length - 1}
                />
              ))}
            </div>
            <div className="sticky bottom-0 -mx-4 mt-4 bg-card2 px-4 pt-2 pb-1">
              <button onClick={save} disabled={saving || (!count && !Object.values(values).some((v) => parseNum(v)))} className="pressable min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40">
                {saving ? 'Enregistrement…' : 'Enregistrer la série'}
              </button>
            </div>
          </>
        ) : (
          <SeriesCompare {...result} onClose={onClose} />
        )}
      </div>
    </BottomSheet>
  )
}

function PoseSlot({ label, file, onPick }: { label: string; file?: File; onPick: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const url = useBlobUrl(file)
  return (
    <button onClick={() => ref.current?.click()} className="pressable relative aspect-[3/4] overflow-hidden rounded-xl bg-card">
      {url ? <img src={url} alt={label} className="size-full object-cover" /> : (
        <span className="flex size-full flex-col items-center justify-center gap-1 text-muted"><IconCamera width={26} height={26} /></span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1.5 text-[13px] font-semibold text-white">{label}</span>
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPick(f) }} />
    </button>
  )
}

function SeriesCompare({ prevPhotos, newPhotos, prevM, newM, onClose }: { date: string; prevPhotos: ProgressPhoto[]; newPhotos: ProgressPhoto[]; prevM?: Measurement; newM?: Measurement; onClose: () => void }) {
  const pairs = POSES.map((p) => ({ label: p.label, before: prevPhotos.find((x) => x.pose === p.value), after: newPhotos.find((x) => x.pose === p.value) }))
    .filter((x): x is { label: string; before: ProgressPhoto; after: ProgressPhoto } => !!x.before && !!x.after)
  const deltas = newM && prevM ? MEASURES.filter(({ key }) => newM[key] !== undefined && prevM[key] !== undefined).map(({ key, label }) => ({ label, d: newM[key]! - prevM[key]!, v: newM[key]! })) : []
  return (
    <>
      <p className="mb-3 text-[15px] text-kcal">Série enregistrée ✓</p>
      {pairs.length === 0 && <p className="text-[15px] text-muted">Pas de photo précédente dans les mêmes poses pour comparer.</p>}
      <div className="space-y-4">
        {pairs.map((p) => (
          <div key={p.label}>
            <p className="mb-1.5 text-[13px] font-medium tracking-wide text-muted uppercase">{p.label}</p>
            <SideBySide before={p.before} after={p.after} />
          </div>
        ))}
      </div>
      {deltas.length > 0 && (
        <>
          <p className="mt-5 mb-1.5 text-[13px] font-medium tracking-wide text-muted uppercase">Mensurations depuis le {longDate(prevM!.date)}</p>
          <div className="overflow-hidden rounded-xl bg-card2">
            {deltas.map((x, i) => (
              <div key={x.label} className={`tabular flex min-h-11 items-center justify-between px-4 text-[15px] ${i < deltas.length - 1 ? 'border-b border-sep' : ''}`}>
                <span>{x.label}</span>
                <span>{fmt1(x.v)} cm <span className={x.d < 0 ? 'text-kcal' : 'text-muted'}>({x.d > 0 ? '+' : x.d < 0 ? '−' : ''}{fmt1(Math.abs(x.d))})</span></span>
              </div>
            ))}
          </div>
        </>
      )}
      <button onClick={onClose} className="pressable mt-5 min-h-[52px] w-full rounded-2xl bg-white/8 text-[17px] font-semibold">Terminé</button>
    </>
  )
}
