import { useEffect, useState } from 'react'
import { Group } from '../components/Group'
import { setGeminiApiKey, useSettings } from '../db/settings'
import { GEMINI_MODEL, GeminiError, testApiKey } from '../lib/gemini'

type TestState = { status: 'idle' } | { status: 'testing' } | { status: 'ok' } | { status: 'error'; message: string }

/** Réglages : clé API Gemini (champ masqué, « Tester », lien vers AI Studio). */
export function GeminiSettings() {
  const { geminiApiKey } = useSettings()
  const [key, setKey] = useState(geminiApiKey ?? '')
  const [visible, setVisible] = useState(false)
  const [test, setTest] = useState<TestState>({ status: 'idle' })

  useEffect(() => setKey(geminiApiKey ?? ''), [geminiApiKey])

  const save = async () => {
    if (key.trim() !== (geminiApiKey ?? '')) {
      await setGeminiApiKey(key)
      setTest({ status: 'idle' })
    }
  }

  const runTest = async () => {
    await save()
    setTest({ status: 'testing' })
    try {
      await testApiKey(key.trim())
      setTest({ status: 'ok' })
    } catch (e) {
      setTest({ status: 'error', message: e instanceof GeminiError ? e.message : 'Test impossible.' })
    }
  }

  return (
    <Group
      title="IA (Google Gemini)"
      footer={
        <>
          Crée une clé gratuite sur{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-accent underline">
            aistudio.google.com
          </a>{' '}
          puis colle-la ici. Elle reste uniquement sur ce téléphone. Modèle : {GEMINI_MODEL}.
          <br />
          <br />
          Avec l'offre gratuite, Google peut utiliser les photos et textes envoyés pour améliorer ses produits : n'envoie rien de
          personnel.
        </>
      }
    >
      <div className="flex min-h-11 items-center gap-2 px-4 py-1.5">
        <input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onBlur={save}
          type={visible ? 'text' : 'password'}
          placeholder="Clé API Gemini"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-mono text-[15px] outline-none placeholder:font-sans placeholder:text-muted"
        />
        {key && (
          <button onClick={() => setVisible(!visible)} className="pressable min-h-9 px-1 text-[15px] text-accent">
            {visible ? 'Masquer' : 'Afficher'}
          </button>
        )}
      </div>
      <div className="flex min-h-11 items-center gap-3 px-4 py-2">
        <span className="flex-1 text-[15px] leading-snug">
          {test.status === 'idle' && <span className="text-muted">{geminiApiKey ? 'Clé enregistrée' : 'Aucune clé'}</span>}
          {test.status === 'testing' && <span className="text-muted">Test en cours…</span>}
          {test.status === 'ok' && <span className="text-kcal">La clé fonctionne ✓</span>}
          {test.status === 'error' && <span className="text-fat">{test.message}</span>}
        </span>
        <button
          onClick={runTest}
          disabled={!key.trim() || test.status === 'testing'}
          className="pressable min-h-9 shrink-0 rounded-full bg-white/10 px-4 text-[15px] font-semibold text-accent disabled:opacity-40"
        >
          Tester
        </button>
      </div>
    </Group>
  )
}
