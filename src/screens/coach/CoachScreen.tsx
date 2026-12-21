import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActionSheet } from '../../components/ActionSheet'
import { IconCoach } from '../../components/icons'
import { ScreenHeader } from '../../components/ScreenHeader'
import { db } from '../../db/db'
import type { ChatMessage } from '../../db/types'
import { askCoach, copyText, summaryForClaude } from '../../lib/coach'
import { showToast } from '../../lib/toast'
import { AiErrorBox, FallbackNote, useAiRun } from '../ai/AiParts'

const SUGGESTIONS = [
  'Que manger ce soir pour finir ma journée ?',
  'Bilan de ma semaine',
  'Faut-il ajuster mes calories ?',
  'Idées de collations protéinées',
]

/** Coach IA : discussion avec l'IA (Claude ou Gemini), qui reçoit à chaque question un résumé à jour des données. */
export function CoachScreen({ onSettings }: { onSettings: () => void }) {
  const messages = useLiveQuery(() => db.chat.orderBy('createdAt').toArray(), [])
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ question: string; error: unknown } | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const ai = useAiRun()
  const bottom = useRef<HTMLDivElement>(null)

  // Fait défiler jusqu'au dernier message.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages?.length, pending, error])

  /** Pose la question ; `retry` = elle est déjà dans la discussion (nouvel essai après une erreur). */
  const ask = async (question: string, retry = false, lite = false) => {
    if (!messages) return
    setError(null)
    let history: ChatMessage[] = messages
    if (retry) {
      const last = messages.at(-1)
      if (last?.role === 'user' && last.text === question) history = messages.slice(0, -1)
    } else {
      await db.chat.add({ role: 'user', text: question, createdAt: Date.now() })
    }
    setPending(true)
    const r = await ai.run((o) => askCoach(question, history, o), lite)
    if (!r) return // annulé
    setPending(false)
    if (r.ok) await db.chat.add({ role: 'model', text: r.value, createdAt: Date.now() })
    else setError({ question, error: r.error })
  }

  const send = (q = text) => {
    const question = q.trim()
    if (!question || pending) return
    setText('')
    ask(question)
  }

  const copySummary = async () => {
    try {
      await copyText(await summaryForClaude())
      showToast('Résumé copié : colle-le dans Claude')
    } catch {
      showToast('Copie impossible')
    }
  }

  const clear = async () => {
    const backup = await db.chat.toArray()
    await db.chat.clear()
    setError(null)
    showToast('Discussion effacée', { label: 'Annuler', run: () => db.chat.bulkPut(backup) })
  }

  const empty = messages?.length === 0 && !pending

  return (
    <>
      <ScreenHeader title="Coach" onSettings={onSettings} />
      <div className="flex gap-2 px-4 pt-3">
        <button onClick={copySummary} className="pressable min-h-9 rounded-full bg-white/8 px-3.5 text-[14px] font-medium text-accent">
          Copier le résumé pour Claude
        </button>
        {!!messages?.length && (
          <button onClick={() => setConfirmClear(true)} className="pressable min-h-9 rounded-full bg-white/8 px-3.5 text-[14px] font-medium text-muted">
            Effacer
          </button>
        )}
      </div>

      {/* Zone des messages : occupe au moins l'écran pour que la saisie reste en bas. */}
      <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-307px)] flex-col px-4 pt-4">
        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
            <div className="mb-4 grid size-16 place-items-center rounded-full bg-card2 text-muted">
              <IconCoach width={30} height={30} />
            </div>
            <p className="text-[17px] font-semibold">Pose une question à ton coach</p>
            <p className="mt-1 text-[15px] leading-snug text-muted">
              Il voit tes objectifs, tes 14 derniers jours, tes repas du jour, ton poids et ta dépense réelle.
            </p>
          </div>
        ) : (
          <div className="flex-1 space-y-2.5">
            {messages?.map((m) => <Bubble key={m.id} m={m} />)}
            {pending && (
              <div className="flex flex-col items-start gap-1">
                <div className="flex items-center gap-1.5 rounded-[18px] rounded-bl-md bg-card2 px-4 py-3">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-2 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${i * 0.2}s` }} />
                  ))}
                </div>
                <p className="px-1 text-[12px] text-muted">
                  {ai.status ?? 'Le coach réfléchit…'}{' '}
                  <button
                    onClick={() => {
                      ai.cancel()
                      setPending(false)
                    }}
                    className="pressable ml-1 font-medium text-accent"
                  >
                    Annuler
                  </button>
                </p>
              </div>
            )}
            {!pending && <FallbackNote model={ai.fallback} />}
            {error && (
              <AiErrorBox
                error={error.error}
                onRetry={() => ask(error.question, true)}
                onRetryLite={() => ask(error.question, true, true)}
                onSettings={onSettings}
              />
            )}
          </div>
        )}
        {/* Suggestions rapides, en bas de la zone, juste au-dessus de la saisie. */}
        {!pending && !error && (messages?.length ?? 0) < 2 && (
          <div className="no-scrollbar -mx-4 mt-auto flex gap-2 overflow-x-auto px-4 pt-4">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} className="pressable shrink-0 rounded-full bg-card2 px-3.5 py-2 text-[14px] text-white">
                {s}
              </button>
            ))}
          </div>
        )}
        <div ref={bottom} />
      </div>

      {/* Saisie : collée en bas de la zone qui défile (la marge du bas laisse la place aux onglets). */}
      <div className="sticky bottom-0 z-10 bg-gradient-to-t from-bg from-80% to-transparent px-4 pt-3 pb-2">
        <Composer value={text} onChange={setText} onSend={() => send()} disabled={pending} />
      </div>

      <ActionSheet
        open={confirmClear}
        title="Effacer toute la discussion avec le coach ?"
        actions={[{ label: 'Effacer la discussion', destructive: true, onSelect: clear }]}
        onClose={() => setConfirmClear(false)}
      />
    </>
  )
}

function Composer({ value, onChange, onSend, disabled }: { value: string; onChange: (v: string) => void; onSend: () => void; disabled: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  // Le champ grandit avec le texte (jusqu'à ~5 lignes).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [value])
  return (
    <div className="flex items-end gap-2 rounded-[22px] border border-sep bg-card py-1 pr-1 pl-4">
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Écris ta question…"
        enterKeyHint="send"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            onSend()
          }
        }}
        className="no-scrollbar max-h-[120px] min-h-9 flex-1 resize-none bg-transparent py-1.5 leading-snug outline-none placeholder:text-muted"
      />
      <button
        onClick={onSend}
        disabled={disabled || !value.trim()}
        aria-label="Envoyer"
        className="pressable grid size-9 shrink-0 place-items-center rounded-full bg-accent text-white disabled:bg-white/10 disabled:text-muted"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      </button>
    </div>
  )
}

function Bubble({ m }: { m: ChatMessage }) {
  if (m.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-[18px] rounded-br-md bg-accent px-3.5 py-2 text-[16px] leading-snug whitespace-pre-wrap text-white">{m.text}</p>
      </div>
    )
  }
  return (
    <div className="flex justify-start">
      <div className="max-w-[90%] rounded-[18px] rounded-bl-md bg-card2 px-3.5 py-2.5 text-[16px] leading-snug select-text">
        <RichText text={m.text} />
      </div>
    </div>
  )
}

/** Mise en forme légère des réponses : **gras** et listes « - ». */
function RichText({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
    )
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (!list.length) return
    blocks.push(
      <ul key={blocks.length} className="space-y-1">
        {list.map((l, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-muted">•</span>
            <span className="flex-1">{inline(l)}</span>
          </li>
        ))}
      </ul>,
    )
    list = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const bullet = line.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/)
    if (bullet) list.push(bullet[1])
    else {
      flush()
      if (line) blocks.push(<p key={blocks.length}>{inline(line.replace(/^#+\s*/, ''))}</p>)
    }
  }
  flush()
  return <div className="space-y-2">{blocks}</div>
}
