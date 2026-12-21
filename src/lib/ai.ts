/** Les tâches confiées à l'IA (Claude ou Gemini) : étiquette, assiette en photo, repas décrit en texte, recette. */
import type { Nutrients } from '../db/types'
import { blobToBase64, compressImage } from './image'
import type { CallOptions, Part } from './gemini'
import { askAi } from './llm'

/** Options communes : avancement affiché à l'écran, modèle léger d'emblée, modèle qui a répondu. */
export interface AiOptions extends Pick<CallOptions, 'onStatus' | 'preferLite'> {
  onModel?: (model: string, usedFallback: boolean) => void
}

async function ask<T>(call: Omit<CallOptions, 'onStatus' | 'preferLite'>, opts: AiOptions): Promise<T> {
  const r = await askAi<T>({ ...call, onStatus: opts.onStatus, preferLite: opts.preferLite })
  opts.onModel?.(r.model, r.usedFallback)
  return r.data
}

/* ---------- Schémas JSON communs ---------- */

const NUTRIENT_PROPS = {
  kcal: { type: 'number', description: 'Énergie en kcal' },
  protein: { type: 'number', description: 'Protéines en g' },
  carbs: { type: 'number', description: 'Glucides en g' },
  fat: { type: 'number', description: 'Lipides en g' },
  fiber: { type: 'number', description: 'Fibres en g (omettre si absent)' },
  sugars: { type: 'number', description: 'dont sucres en g (omettre si absent)' },
  salt: { type: 'number', description: 'Sel en g (omettre si absent)' },
  satFat: { type: 'number', description: 'dont acides gras saturés en g (omettre si absent)' },
}
const NUTRIENTS_REQUIRED = ['kcal', 'protein', 'carbs', 'fat']

type RawNutrients = { kcal: number; protein: number; carbs: number; fat: number; fiber?: number | null; sugars?: number | null; salt?: number | null; satFat?: number | null }

/** Nettoie des valeurs renvoyées par l'IA (null → absent, négatifs → 0, arrondi). */
export function cleanNutrients(v: RawNutrients): Nutrients {
  const c = (x: number | null | undefined) =>
    x === null || x === undefined || !Number.isFinite(x) ? undefined : Math.max(0, Math.round(x * 100) / 100)
  return {
    kcal: c(v.kcal) ?? 0, protein: c(v.protein) ?? 0, carbs: c(v.carbs) ?? 0, fat: c(v.fat) ?? 0,
    fiber: c(v.fiber), sugars: c(v.sugars), salt: c(v.salt), satFat: c(v.satFat),
  }
}

async function imagePart(photo: Blob): Promise<Part> {
  // 1024 px suffisent pour lire une étiquette ou reconnaître un plat : l'envoi reste léger et rapide.
  const jpeg = await compressImage(photo, 1024, 0.8)
  return { inline_data: { mime_type: 'image/jpeg', data: await blobToBase64(jpeg) } }
}

/* ---------- 1. Étiquette nutritionnelle ---------- */

export interface LabelColumn {
  /** Intitulé tel qu'affiché, ex. « Pour 100 g », « Par portion (30 g) », « Préparé ». */
  label: string
  /** Poids (g ou ml) auquel la colonne se rapporte : 100 pour « pour 100 g », 30 pour une portion de 30 g. Null si inconnu. */
  basisGrams: number | null
  values: Nutrients
}

export interface LabelResult {
  name?: string
  brand?: string
  /** Taille de portion indiquée sur l'emballage, en g. */
  servingGrams?: number
  columns: LabelColumn[]
}

const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Nom du produit (omettre si non visible)' },
    brand: { type: 'string', description: 'Marque (omettre si non visible)' },
    servingGrams: { type: 'number', description: 'Taille de la portion indiquée, en grammes (omettre si absente)' },
    columns: {
      type: 'array',
      description: 'Chaque colonne de valeurs du tableau, séparément',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Intitulé de la colonne, en français, ex. « Pour 100 g », « Par portion (30 g) »' },
          basisGrams: { type: 'number', description: 'Poids en g (ou ml) de la colonne : 100 pour « pour 100 g » (omettre si inconnu)' },
          ...NUTRIENT_PROPS,
        },
        required: ['label', ...NUTRIENTS_REQUIRED],
      },
    },
  },
  required: ['columns'],
}

export async function readLabel(photo: Blob, opts: AiOptions = {}): Promise<LabelResult> {
  type Raw = { name?: string | null; brand?: string | null; servingGrams?: number | null; columns: Array<RawNutrients & { label: string; basisGrams?: number | null }> }
  const r = await ask<Raw>({
    system:
      'Tu lis des tableaux de valeurs nutritionnelles sur des emballages alimentaires. ' +
      'Recopie exactement les chiffres imprimés, sans rien inventer. Renvoie chaque colonne séparément ' +
      '(pour 100 g, par portion, produit préparé…). Si seuls les kJ sont indiqués, convertis en kcal (÷ 4,184). ' +
      'Si le sodium est indiqué au lieu du sel, sel = sodium × 2,5. Omets une valeur absente.',
    parts: [await imagePart(photo), { text: 'Lis ce tableau nutritionnel.' }],
    schema: LABEL_SCHEMA,
  }, opts)
  return {
    name: r.name?.trim() || undefined,
    brand: r.brand?.trim() || undefined,
    servingGrams: r.servingGrams && r.servingGrams > 0 ? r.servingGrams : undefined,
    columns: (r.columns ?? []).map((c) => ({
      label: c.label,
      basisGrams: c.basisGrams && c.basisGrams > 0 ? c.basisGrams : null,
      values: cleanNutrients(c),
    })),
  }
}

/* ---------- 2 et 3. Repas : photo d'assiette ou description texte ---------- */

export interface MealItem {
  name: string
  /** Quantité estimée, en g. */
  grams: number
  /** Valeurs pour 100 g (pour recalculer quand on change la quantité). */
  per100g: Nutrients
}

const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nom de l’aliment en français, précis (ex. « Riz basmati cuit »)' },
          grams: { type: 'number', description: 'Quantité estimée en grammes (poids cuit si cuit)' },
          per100g: {
            type: 'object',
            description: 'Valeurs nutritionnelles pour 100 g de cet aliment tel que consommé',
            properties: NUTRIENT_PROPS,
            required: NUTRIENTS_REQUIRED,
          },
        },
        required: ['name', 'grams', 'per100g'],
      },
    },
  },
  required: ['items'],
}

const MEAL_SYSTEM =
  'Tu es un diététicien qui estime le contenu d’un repas. Décompose-le en aliments distincts ' +
  '(féculent, protéine, légumes, sauce, matière grasse de cuisson…). Pour chacun, estime la quantité en grammes ' +
  '(poids tel que mangé) et donne des valeurs pour 100 g réalistes, proches de la table Ciqual de l’Anses. ' +
  'Tiens compte des précisions de l’utilisateur (quantités, cuisson, huile). Noms en français.'

type RawMeal = { items: Array<{ name: string; grams: number; per100g: RawNutrients }> }

const toItems = (r: RawMeal): MealItem[] =>
  (r.items ?? [])
    .filter((i) => i.name?.trim())
    .map((i) => ({ name: i.name.trim(), grams: Math.max(1, Math.round(i.grams || 100)), per100g: cleanNutrients(i.per100g) }))

export async function analyzePlate(photo: Blob, note: string, opts: AiOptions = {}): Promise<MealItem[]> {
  const text = note.trim()
    ? `Estime le contenu de cette assiette. Précisions : ${note.trim()}`
    : 'Estime le contenu de cette assiette.'
  return toItems(await ask<RawMeal>({ system: MEAL_SYSTEM, parts: [await imagePart(photo), { text }], schema: MEAL_SCHEMA }, opts))
}

export async function analyzeDescription(description: string, opts: AiOptions = {}): Promise<MealItem[]> {
  return toItems(
    await ask<RawMeal>({
      system: MEAL_SYSTEM,
      parts: [{ text: `Voici ce que j’ai mangé : ${description.trim()}` }],
      schema: MEAL_SCHEMA,
    }, opts),
  )
}

/* ---------- 4. Recette (texte collé ou photo) ---------- */

export interface RecipeResult {
  name?: string
  servings?: number
  items: MealItem[]
}

const RECIPE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Nom de la recette en français (omettre si inconnu)' },
    servings: { type: 'number', description: 'Nombre de portions indiqué par la recette (omettre si absent)' },
    items: MEAL_SCHEMA.properties.items,
  },
  required: ['items'],
}

const RECIPE_SYSTEM =
  'Tu extrais la liste des ingrédients d’une recette, avec leur quantité en grammes. ' +
  'Convertis les unités (cuillère à soupe, verre, pièce, ml…) en grammes de façon réaliste ' +
  '(ex. 1 œuf ≈ 55 g, 1 c. à soupe d’huile ≈ 12 g, 100 ml de lait ≈ 103 g). ' +
  'Donne pour chaque ingrédient les valeurs pour 100 g tel qu’il est utilisé (cru si cru), proches de la table Ciqual de l’Anses. ' +
  'Ignore les ingrédients sans apport (sel, poivre, eau, épices en très petite quantité). Noms en français.'

export async function analyzeRecipe(input: { text?: string; photo?: Blob }, opts: AiOptions = {}): Promise<RecipeResult> {
  const parts: Part[] = input.photo
    ? [await imagePart(input.photo), { text: 'Extrais les ingrédients de cette recette.' }]
    : [{ text: `Voici la recette :\n${input.text?.trim() ?? ''}` }]
  type Raw = RawMeal & { name?: string | null; servings?: number | null }
  const r = await ask<Raw>({ system: RECIPE_SYSTEM, parts, schema: RECIPE_SCHEMA }, opts)
  return {
    name: r.name?.trim() || undefined,
    servings: r.servings && r.servings > 0 ? Math.round(r.servings * 2) / 2 : undefined,
    items: toItems(r),
  }
}
