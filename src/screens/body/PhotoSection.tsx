import { useEffect, useMemo, useRef, useState } from 'react'
import { BottomSheet } from '../../components/BottomSheet'
import { ChartCard, longDate } from '../../components/charts'
import { Chips } from '../../components/Chips'
import { DateField } from '../../components/FormField'
import { Segmented } from '../../components/Group'
import { IconChevronLeft, IconChevronRight, IconClose, IconTrash } from '../../components/icons'
import { addPhoto, deletePhoto, POSES, restorePhoto } from '../../db/body'
import type { DayKey, PhotoPose, ProgressPhoto } from '../../db/types'
import { todayKey } from '../../lib/date'
import { compressImage } from '../../lib/image'
import { showToast } from '../../lib/toast'
import { AddButton } from './WeightSection'

const POSE_LABEL: Record<PhotoPose, string> = { face: 'Face', profil: 'Profil', dos: 'Dos' }

/** Adresse temporaire d'une image stockée (libérée quand on n'en a plus besoin). */
export function useBlobUrl(blob: Blob | undefined): string | undefined {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : undefined), [blob])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return url
}

function Thumb({ photo, className = '', onClick }: { photo: ProgressPhoto; className?: string; onClick?: () => void }) {
  const url = useBlobUrl(photo.blob)
  return (
    <button onClick={onClick} className={`pressable relative overflow-hidden rounded-lg bg-white/5 ${className}`}>
      {url && <img src={url} alt="" className="size-full object-cover" draggable={false} />}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 pt-4 pb-1 text-left text-[11px] font-medium text-white">
        {POSE_LABEL[photo.pose]}
      </span>
    </button>
  )
}

type Filter = PhotoPose | 'all'

/** Photos de progression : ajout, galerie par date, visionneuse et comparateur avant / après. */
export function PhotoSection({ photos }: { photos: ProgressPhoto[] }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [viewer, setViewer] = useState<number | null>(null)
  const [compare, setCompare] = useState(false)

  const shown = photos.filter((p) => filter === 'all' || p.pose === filter)
  // Galerie : du plus récent au plus ancien, groupée par date.
  const byDate = useMemo(() => {
    const m = new Map<DayKey, ProgressPhoto[]>()
    for (const p of [...shown].reverse()) m.set(p.date, [...(m.get(p.date) ?? []), p])
    return [...m]
  }, [shown])
  const ordered = byDate.flatMap(([, l]) => l)
  const canCompare = POSES.some((p) => photos.filter((x) => x.pose === p.value).length >= 2)

  return (
    <ChartCard title="Photos" subtitle="Elles restent uniquement sur ton téléphone" right={<AddButton label="Photo" onClick={() => fileRef.current?.click()} />}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) setFile(f)
        }}
      />
      {photos.length === 0 ? (
        <p className="text-[15px] leading-snug text-muted">
          Prends-toi en photo de face, de profil et de dos, toujours au même endroit et avec la même lumière, toutes les 2 à 4 semaines.
        </p>
      ) : (
        <>
          <Chips value={filter} onChange={setFilter} options={[{ value: 'all', label: 'Toutes' }, ...POSES]} />
          <div className="mt-3 space-y-3">
            {byDate.length === 0 && <p className="text-[14px] text-muted">Aucune photo de ce type.</p>}
            {byDate.map(([date, list]) => (
              <div key={date}>
                <p className="mb-1.5 text-[13px] text-muted">{longDate(date)}</p>
                <div className="grid grid-cols-3 gap-2">
                  {list.map((p) => (
                    <Thumb key={p.id} photo={p} className="aspect-[3/4]" onClick={() => setViewer(ordered.indexOf(p))} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button
            onClick={() => setCompare(true)}
            disabled={!canCompare}
            className="pressable mt-4 min-h-11 w-full rounded-xl bg-white/8 text-[16px] font-semibold text-accent disabled:text-muted"
          >
            Comparer avant / après
          </button>
          {!canCompare && <p className="mt-1.5 text-center text-[12px] text-muted">Il faut au moins 2 photos de la même pose.</p>}
        </>
      )}

      <PhotoAddSheet file={file} photos={photos} onClose={() => setFile(null)} />
      {viewer !== null && ordered[viewer] && (
        <PhotoViewer list={ordered} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
      )}
      {compare && <Compare photos={photos} onClose={() => setCompare(false)} />}
    </ChartCard>
  )
}

/** Après le choix d'une photo : date, pose, aperçu, enregistrement (compressée en JPEG ~1400 px). */
function PhotoAddSheet({ file, photos, onClose }: { file: File | null; photos: ProgressPhoto[]; onClose: () => void }) {
  const [date, setDate] = useState<DayKey>(todayKey())
  const [pose, setPose] = useState<PhotoPose>('face')
  const [saving, setSaving] = useState(false)
  const url = useBlobUrl(file ?? undefined)

  useEffect(() => {
    if (!file) return
    const today = todayKey()
    setDate(today)
    setSaving(false)
    // Pose proposée : la première pas encore prise aujourd'hui.
    const taken = new Set(photos.filter((p) => p.date === today).map((p) => p.pose))
    setPose(POSES.find((p) => !taken.has(p.value))?.value ?? 'face')
  }, [file]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!file) return
    setSaving(true)
    try {
      const blob = await compressImage(file, 1400, 0.82)
      await addPhoto(date, pose, blob)
      showToast(`Photo ${POSE_LABEL[pose].toLowerCase()} enregistrée`)
      onClose()
    } catch {
      setSaving(false)
      showToast('Impossible de lire cette photo')
    }
  }

  return (
    <BottomSheet open={!!file} onClose={onClose} title="Nouvelle photo">
      {url && (
        <div className="mx-auto mb-4 aspect-[3/4] w-44 overflow-hidden rounded-xl bg-white/5">
          <img src={url} alt="" className="size-full object-cover" />
        </div>
      )}
      <p className="mb-2 text-[13px] font-medium tracking-wide text-muted uppercase">Pose</p>
      <Chips value={pose} onChange={setPose} options={POSES} />
      <div className="mt-4 overflow-hidden rounded-xl bg-card">
        <DateField value={date} onChange={setDate} max={todayKey()} last />
      </div>
      <button
        onClick={save}
        disabled={saving}
        className="pressable mt-5 min-h-[52px] w-full rounded-2xl bg-accent text-[17px] font-semibold text-white disabled:opacity-40"
      >
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </BottomSheet>
  )
}

/** Écran noir plein écran avec barre du haut. */
function FullScreen({ title, onClose, children, right }: { title: string; onClose: () => void; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="app-frame animate-fade-in z-[56] flex flex-col bg-black">
      <div className="pt-header flex h-[calc(env(safe-area-inset-top)+16px+44px)] shrink-0 items-center px-1">
        <button onClick={onClose} aria-label="Fermer" className="pressable grid size-11 place-items-center text-white">
          <IconClose width={24} height={24} />
        </button>
        <p className="flex-1 text-center text-[16px] font-semibold">{title}</p>
        <div className="grid size-11 place-items-center">{right}</div>
      </div>
      {children}
    </div>
  )
}

function PhotoViewer({ list, index, onIndex, onClose }: { list: ProgressPhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const p = list[index]
  const url = useBlobUrl(p.blob)
  const remove = async () => {
    const copy = { ...p }
    await deletePhoto(p.id!)
    onClose()
    showToast('Photo supprimée', { label: 'Annuler', run: () => restorePhoto(copy) })
  }
  return (
    <FullScreen
      title={`${POSE_LABEL[p.pose]} · ${longDate(p.date)}`}
      onClose={onClose}
      right={
        <button onClick={remove} aria-label="Supprimer la photo" className="pressable grid size-11 place-items-center text-fat">
          <IconTrash width={22} height={22} />
        </button>
      }
    >
      <div className="relative min-h-0 flex-1">
        {url && <img src={url} alt="" className="size-full object-contain" />}
        {index > 0 && (
          <button onClick={() => onIndex(index - 1)} aria-label="Photo précédente" className="pressable absolute top-1/2 left-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50">
            <IconChevronLeft width={24} height={24} />
          </button>
        )}
        {index < list.length - 1 && (
          <button onClick={() => onIndex(index + 1)} aria-label="Photo suivante" className="pressable absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50">
            <IconChevronRight width={24} height={24} />
          </button>
        )}
      </div>
      <p className="pb-safe py-3 text-center text-[13px] text-muted">
        {index + 1} / {list.length}
      </p>
    </FullScreen>
  )
}

/** Comparateur : même pose, deux dates, en curseur de glissement ou côte à côte. */
function Compare({ photos, onClose }: { photos: ProgressPhoto[]; onClose: () => void }) {
  const available = POSES.filter((p) => photos.filter((x) => x.pose === p.value).length >= 2)
  const [pose, setPose] = useState<PhotoPose>(available[0]?.value ?? 'face')
  const list = photos.filter((p) => p.pose === pose)
  const [beforeId, setBeforeId] = useState<number | undefined>()
  const [afterId, setAfterId] = useState<number | undefined>()
  const [mode, setMode] = useState<'slider' | 'side'>('slider')

  // Par défaut : la plus ancienne et la plus récente de la pose choisie.
  useEffect(() => {
    setBeforeId(list[0]?.id)
    setAfterId(list.at(-1)?.id)
  }, [pose]) // eslint-disable-line react-hooks/exhaustive-deps

  const before = list.find((p) => p.id === beforeId) ?? list[0]
  const after = list.find((p) => p.id === afterId) ?? list.at(-1)

  return (
    <FullScreen title="Avant / après" onClose={onClose}>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        <div className="flex items-center justify-between gap-2">
          <Chips value={pose} onChange={setPose} options={available} />
          <Segmented value={mode} onChange={setMode} options={[{ value: 'slider', label: 'Curseur' }, { value: 'side', label: 'Côte à côte' }]} />
        </div>
        {before && after && (
          <div className="mt-3">
            {mode === 'slider' ? <Slider before={before} after={after} /> : <SideBySide before={before} after={after} />}
          </div>
        )}
        <Picker title="Avant" list={list} selected={before?.id} onSelect={setBeforeId} />
        <Picker title="Après" list={list} selected={after?.id} onSelect={setAfterId} />
      </div>
    </FullScreen>
  )
}

function Label({ text, side }: { text: string; side: 'left' | 'right' }) {
  return (
    <span className={`pointer-events-none absolute top-2 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-semibold ${side === 'left' ? 'left-2' : 'right-2'}`}>
      {text}
    </span>
  )
}

/** Les deux photos superposées ; glisser le doigt déplace la séparation. */
function Slider({ before, after }: { before: ProgressPhoto; after: ProgressPhoto }) {
  const [pos, setPos] = useState(50)
  const ref = useRef<HTMLDivElement>(null)
  const b = useBlobUrl(before.blob)
  const a = useBlobUrl(after.blob)
  const move = (x: number) => {
    const r = ref.current!.getBoundingClientRect()
    setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100)))
  }
  return (
    <div
      ref={ref}
      className="relative aspect-[3/4] touch-none overflow-hidden rounded-xl bg-white/5 select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e.clientX)
      }}
      onPointerMove={(e) => e.buttons && move(e.clientX)}
    >
      {a && <img src={a} alt="Après" className="absolute inset-0 size-full object-cover" draggable={false} />}
      {b && (
        <img
          src={b}
          alt="Avant"
          className="absolute inset-0 size-full object-cover"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
          draggable={false}
        />
      )}
      <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow" style={{ left: `${pos}%` }}>
        <div className="absolute top-1/2 left-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-lg">
          <span className="flex">
            <IconChevronLeft width={14} height={14} strokeWidth={3} />
            <IconChevronRight width={14} height={14} strokeWidth={3} />
          </span>
        </div>
      </div>
      <Label text={`Avant · ${longDate(before.date)}`} side="left" />
      <Label text={`Après · ${longDate(after.date)}`} side="right" />
    </div>
  )
}

export function SideBySide({ before, after }: { before: ProgressPhoto; after: ProgressPhoto }) {
  const b = useBlobUrl(before.blob)
  const a = useBlobUrl(after.blob)
  return (
    <div className="grid grid-cols-2 gap-2">
      {[
        { url: b, p: before, t: 'Avant' },
        { url: a, p: after, t: 'Après' },
      ].map(({ url, p, t }) => (
        <div key={t}>
          <div className="aspect-[3/4] overflow-hidden rounded-xl bg-white/5">{url && <img src={url} alt={t} className="size-full object-cover" />}</div>
          <p className="mt-1.5 text-center text-[13px]">
            <span className="font-semibold">{t}</span> <span className="text-muted">· {longDate(p.date)}</span>
          </p>
        </div>
      ))}
    </div>
  )
}

function Picker({ title, list, selected, onSelect }: { title: string; list: ProgressPhoto[]; selected?: number; onSelect: (id: number) => void }) {
  return (
    <div className="mt-4">
      <p className="mb-1.5 text-[13px] font-medium tracking-wide text-muted uppercase">{title}</p>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1">
        {list.map((p) => (
          <div key={p.id} className="shrink-0 text-center">
            <Thumb
              photo={p}
              onClick={() => onSelect(p.id!)}
              className={`aspect-[3/4] w-16 ring-2 ${p.id === selected ? 'ring-accent' : 'ring-transparent'}`}
            />
            <p className="mt-1 text-[11px] text-muted">{longDate(p.date)}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
