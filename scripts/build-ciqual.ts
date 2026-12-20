/**
 * Convertit la table CIQUAL (ANSES) en un JSON compact embarqué dans l'app.
 *
 * Lancer : npm run ciqual
 * - télécharge le fichier Excel officiel dans scripts/.cache/ (s'il n'y est pas déjà) ;
 * - écrit src/data/ciqual.json.
 *
 * Source : https://ciqual.anses.fr (Table Ciqual 2025, licence ouverte).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import readXlsxFile from 'read-excel-file/node'

const URL = 'https://ciqual.anses.fr/assets/cms-files/aa2f9d380409ae5a/Table_Ciqual_2025_FR_2025_11_03.xlsx'
const VERSION = 'Ciqual 2025 (03/11/2025)'
const CACHE = 'scripts/.cache/ciqual.xlsx'

// Colonnes du fichier Excel (vérifiées sur la version 2025).
const COL = {
  group: 3, code: 6, name: 7,
  kcal: 10, // Énergie, Règlement UE 1169/2011 (kcal/100 g), comme sur les étiquettes
  protein: 14, proteinAlt: 15, carbs: 16, fat: 17, sugars: 18, fiber: 26, satFat: 31, salt: 49,
}

/**
 * Cellule CIQUAL → nombre.
 * « 12,5 » → 12.5 ; « traces » ou « < 0,2 » → 0 (quantité négligeable) ; « - » → null (inconnu).
 */
function num(v: unknown): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return v
  const s = String(v).trim()
  if (s === '' || s === '-') return null
  if (s.startsWith('<') || /^traces?$/i.test(s)) return 0
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

const round = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100)

if (!existsSync(CACHE)) {
  mkdirSync('scripts/.cache', { recursive: true })
  console.log('Téléchargement de la table CIQUAL…')
  const res = await fetch(URL)
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`)
  writeFileSync(CACHE, Buffer.from(await res.arrayBuffer()))
}

const sheets = (await readXlsxFile(CACHE)) as unknown as Array<{ sheet: string; data: unknown[][] }>
const rows = sheets[0].data.slice(1)

const groups: string[] = []
const groupIndex = (g: string) => {
  let i = groups.indexOf(g)
  if (i < 0) i = groups.push(g) - 1
  return i
}

type Row = [code: string, name: string, group: number, kcal: number, protein: number, carbs: number, fat: number,
  fiber: number | null, sugars: number | null, salt: number | null, satFat: number | null]
const foods: Row[] = []
let skipped = 0

for (const r of rows) {
  const name = String(r[COL.name] ?? '').trim()
  const protein = num(r[COL.protein]) ?? num(r[COL.proteinAlt])
  const carbs = num(r[COL.carbs])
  const fat = num(r[COL.fat])
  let kcal = num(r[COL.kcal])
  // Sans kcal, on les recalcule si les trois macros sont connues.
  if (kcal === null && protein !== null && carbs !== null && fat !== null) kcal = protein * 4 + carbs * 4 + fat * 9
  // Aliment inutilisable pour le suivi : on l'écarte.
  if (!name || kcal === null) { skipped++; continue }
  const group = String(r[COL.group] ?? '').trim() || 'autres'
  foods.push([
    String(r[COL.code]), name, groupIndex(group), round(kcal)!, round(protein ?? 0)!, round(carbs ?? 0)!, round(fat ?? 0)!,
    round(num(r[COL.fiber])), round(num(r[COL.sugars])), round(num(r[COL.salt])), round(num(r[COL.satFat])),
  ])
}

mkdirSync('src/data', { recursive: true })
writeFileSync('src/data/ciqual.json', JSON.stringify({ version: VERSION, groups, foods }))
console.log(`${foods.length} aliments écrits dans src/data/ciqual.json (${skipped} écartés faute de calories).`)
