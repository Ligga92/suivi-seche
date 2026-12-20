/**
 * Coach IA : contexte compact envoyé à Gemini à chaque question (et copié pour Claude),
 * consignes du coach et appel.
 */
import { db } from '../db/db'
import { DEFAULT_GOALS, DEFAULT_PROFILE } from '../db/settings'
import type { ChatMessage, Measurement } from '../db/types'
import { addDays, fromKey, todayKey } from './date'
import { fmt, fmt1 } from './format'
import { askGeminiFull } from './gemini'
import type { AiOptions } from './ai'
import { MEAL_LABELS, MEAL_ORDER } from './meals'
import { carbsGoal } from './nutrition'
import { adaptiveTdee, buildDays, weightTrend } from './stats'

const dayLabel = (k: string) => fromKey(k).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

/** Résumé texte des données de l'app : objectifs, 14 derniers jours, repas du jour, poids, dépense, mensurations, aliments fréquents. */
export async function buildCoachContext(): Promise<string> {
  const today = todayKey()
  const from30 = addDays(today, -29)
  const from14 = addDays(today, -13)
  const [settings, entries, days, weights, measurements] = await Promise.all([
    db.settings.get('app'),
    db.entries.where('date').between(from30, today, true, true).toArray(),
    db.days.where('date').between(from30, today, true, true).toArray(),
    db.weights.orderBy('date').toArray(),
    db.measurements.orderBy('date').toArray(),
  ])
  const goals = { ...DEFAULT_GOALS, ...settings?.goals }
  const profile = { ...DEFAULT_PROFILE, ...settings?.profile }
  const all = buildDays(from30, today, entries, days, weights, goals)
  const L: string[] = []

  L.push(`Date du jour : ${dayLabel(today)} (${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}).`)
  L.push(`Profil : ${profile.sex}, ${profile.age} ans, ${profile.heightCm} cm. En sèche (perdre du gras en gardant le muscle), muscu 3×/semaine.`)
  L.push(
    `Objectifs : ${fmt(goals.kcalRest)} kcal repos / ${fmt(goals.kcalTraining)} kcal séance, protéines ${goals.protein} g, lipides ${goals.fat} g, ` +
      `glucides ${carbsGoal(goals.kcalRest, goals.protein, goals.fat)} g (repos) / ${carbsGoal(goals.kcalTraining, goals.protein, goals.fat)} g (séance), ` +
      `fibres ${goals.fiber} g, eau ${fmt1(goals.waterMl / 1000)} L, ${fmt(goals.steps)} pas, poids visé ${fmt1(goals.targetWeightKg)} kg.`,
  )

  // 14 derniers jours
  L.push('', '14 derniers jours (kcal / prot / gluc / lip en g, séance, pas, eau, sommeil) :')
  for (const s of all.filter((x) => x.date >= from14)) {
    const parts = [
      s.logged ? `${fmt(s.kcal)} kcal, P ${fmt(s.protein)} G ${fmt(s.carbs)} L ${fmt(s.fat)}` : 'rien noté',
      s.training ? 'séance' : 'repos',
      s.steps !== undefined ? `${fmt(s.steps)} pas` : null,
      s.waterMl ? `eau ${fmt1(s.waterMl / 1000)} L` : null,
      s.sleepHours !== undefined ? `sommeil ${fmt1(s.sleepHours)} h` : null,
      s.weight !== undefined ? `pesée ${fmt1(s.weight)} kg` : null,
    ].filter(Boolean)
    L.push(`- ${dayLabel(s.date)}${s.date === today ? ' (aujourd’hui, en cours)' : ''} : ${parts.join(', ')}`)
  }
  const logged = all.filter((s) => s.logged && s.date >= from14 && s.date < today)
  if (logged.length) {
    const avg = (f: (s: (typeof logged)[number]) => number) => logged.reduce((a, s) => a + f(s), 0) / logged.length
    L.push(`Moyenne des jours notés terminés : ${fmt(avg((s) => s.kcal))} kcal, P ${fmt(avg((s) => s.protein))} g, G ${fmt(avg((s) => s.carbs))} g, L ${fmt(avg((s) => s.fat))} g.`)
  }

  // Repas du jour
  const todayEntries = entries.filter((e) => e.date === today)
  L.push('', 'Repas du jour :')
  if (!todayEntries.length) L.push('- rien noté pour l’instant')
  for (const slot of MEAL_ORDER) {
    const list = todayEntries.filter((e) => e.meal === slot)
    if (!list.length) continue
    const items = list.map((e) => `${e.name} ${e.portionOnly ? `${fmt1(e.grams / 100)} portion` : `${fmt(e.grams)} g`} (${fmt(e.totals.kcal)} kcal, P ${fmt(e.totals.protein)})`)
    L.push(`- ${MEAL_LABELS[slot]} : ${items.join(' ; ')}`)
  }
  const t = all.at(-1)!
  const target = t.target
  L.push(`Total du jour : ${fmt(t.kcal)} / ${fmt(target)} kcal (reste ${fmt(target - t.kcal)}), protéines ${fmt(t.protein)} / ${goals.protein} g, glucides ${fmt(t.carbs)} g, lipides ${fmt(t.fat)} / ${goals.fat} g. Aujourd’hui : ${t.training ? 'jour de séance' : 'jour de repos'}.`)

  // Poids
  L.push('', 'Poids :')
  if (!weights.length) L.push('- aucune pesée')
  else {
    const trend = weightTrend(weights)
    const last = weights.at(-1)!
    const trendAtOrBefore = (k: string) => {
      const w = [...weights].reverse().find((x) => x.date <= k)
      return w ? trend.get(w.date) : undefined
    }
    const now = trend.get(last.date)!
    const ago7 = trendAtOrBefore(addDays(today, -7))
    const ago28 = trendAtOrBefore(addDays(today, -28))
    L.push(`- dernière pesée ${fmt1(last.kg)} kg (${dayLabel(last.date)}), moyenne 7 j ${fmt1(now)} kg`)
    if (ago7 !== undefined) L.push(`- moyenne 7 j il y a une semaine : ${fmt1(ago7)} kg`)
    if (ago28 !== undefined) L.push(`- moyenne 7 j il y a 4 semaines : ${fmt1(ago28)} kg`)
    L.push(`- première pesée : ${fmt1(weights[0].kg)} kg (${dayLabel(weights[0].date)})`)
  }

  // Dépense réelle
  const tdee = adaptiveTdee(all, weights, goals.targetWeightKg)
  L.push('', tdee.ok
    ? `Dépense réelle estimée (TDEE adaptatif, 21 j) : ${fmt(tdee.tdee)} kcal/j ; apport moyen ${fmt(tdee.intake)} kcal ; rythme ${tdee.kgPerWeek > 0 ? '+' : ''}${fmt1(tdee.kgPerWeek)} kg/semaine.`
    : `Dépense réelle : pas encore calculable (${tdee.reason})`)

  // Mensurations
  if (measurements.length) {
    const fmtM = (m: Measurement) =>
      [['taille', m.waistCm], ['hanches', m.hipsCm], ['poitrine', m.chestCm], ['bras', m.armCm], ['cuisse', m.thighCm]]
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${k} ${fmt1(v as number)}`)
        .join(', ')
    L.push(`Mensurations (cm) : dernières ${dayLabel(measurements.at(-1)!.date)} : ${fmtM(measurements.at(-1)!)}.`)
    if (measurements.length > 1) L.push(`Premières (${dayLabel(measurements[0].date)}) : ${fmtM(measurements[0])}.`)
  }

  // Aliments les plus utilisés (30 jours)
  const counts = new Map<string, number>()
  for (const e of entries) counts.set(e.name, (counts.get(e.name) ?? 0) + 1)
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12)
  if (top.length) L.push(`Aliments les plus notés (30 j) : ${top.map(([n, c]) => `${n} (${c}×)`).join(', ')}.`)

  return L.join('\n')
}

export const COACH_SYSTEM = `Tu es le coach nutrition de l'utilisateur, dans son app de suivi de sèche.
Règles :
- Tutoie-le, réponds en français.
- Réponses courtes et concrètes : quelques phrases ou une petite liste, avec des quantités en grammes et des kcal quand c'est utile.
- Appuie-toi sur les données fournies, sans les répéter ni rappeler son profil.
- Pas de diagnostic médical : pour un problème de santé, conseille un professionnel.
- Ne conseille jamais moins de 1 800 kcal par jour.
- Mise en forme : texte simple, **gras** pour l'essentiel, listes avec « - ». Pas de titres ni de tableaux.`

/** Messages envoyés comme historique (les plus récents). */
const HISTORY = 12

/** Pose une question au coach : contexte frais + historique récent + question. */
export async function askCoach(question: string, history: ChatMessage[], opts: AiOptions): Promise<string> {
  const context = await buildCoachContext()
  const r = await askGeminiFull<{ reply: string }>({
    system: COACH_SYSTEM,
    history: history.slice(-HISTORY).map((m) => ({ role: m.role, text: m.text })),
    parts: [{ text: `Données de l'app (à jour) :\n${context}\n\nMa question : ${question}` }],
    schema: { type: 'object', properties: { reply: { type: 'string', description: 'Ta réponse au format texte simple' } }, required: ['reply'] },
    temperature: 0.6,
    onStatus: opts.onStatus,
    preferLite: opts.preferLite,
  })
  opts.onModel?.(r.model, r.usedFallback)
  return r.data.reply.trim()
}

/** Résumé à coller dans une conversation Claude. */
export async function summaryForClaude(): Promise<string> {
  return `Voici le résumé de mon suivi de sèche (export de mon app « Suivi Sèche »). Aide-moi à l'analyser.\n\n${await buildCoachContext()}`
}

/** Copie un texte dans le presse-papiers (avec une solution de secours pour les vieux Safari). */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}
