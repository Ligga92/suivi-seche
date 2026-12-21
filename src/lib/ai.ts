/** Les tâches confiées à l'IA (Claude ou Gemini) : étiquette, assiette en photo, repas décrit en texte, recette. */
import type { Nutrients, Portion, StockItem } from '../db/types'
import { blobToBase64, compressImage } from './image'
import type { CallOptions, Part } from './gemini'
import { askAi } from './llm'
import { AiError } from './aiError'
import { askClaudeFull, CLAUDE_MODEL } from './claude'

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
  /** Unité naturelle dans laquelle la quantité a été donnée (« 2 œufs »). */
  unit?: Portion
  /** Valeurs pour 100 g (pour recalculer quand on change la quantité). */
  per100g: Nutrients
}

/** Unité naturelle (« œuf » de 60 g, « tasse » de 150 ml…). */
const UNIT_SCHEMA = {
  type: 'object',
  description: 'Unité naturelle : nom au singulier sans le nombre (« œuf », « tasse », « tranche », « c. à soupe »), pluriel, poids d’une unité en g (ml pour un liquide), liquide ou non',
  properties: {
    label: { type: 'string' },
    plural: { type: 'string' },
    grams: { type: 'number' },
    ml: { type: 'boolean' },
  },
  required: ['label', 'plural', 'grams', 'ml'],
}
type RawUnit = { label: string; plural?: string; grams: number; ml?: boolean }
const cleanUnit = (u?: RawUnit | null): Portion | undefined =>
  u && u.label?.trim() && u.grams > 0
    ? { label: u.label.trim(), plural: u.plural?.trim() || undefined, grams: Math.round(u.grams * 10) / 10, ml: u.ml || undefined }
    : undefined

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Nom de l’aliment en français, précis (ex. « Riz basmati cuit »)' },
    grams: { type: 'number', description: 'Quantité totale en grammes (poids cuit si cuit, ml pour un liquide)' },
    count: { type: 'number', description: 'Nombre d’unités si la quantité se compte en unités naturelles (2 œufs, 1 café, 3 tranches) ; omettre sinon' },
    unit: UNIT_SCHEMA,
    per100g: {
      type: 'object',
      description: 'Valeurs nutritionnelles pour 100 g de cet aliment tel que consommé',
      properties: NUTRIENT_PROPS,
      required: NUTRIENTS_REQUIRED,
    },
  },
  required: ['name', 'grams', 'per100g'],
}

const MEAL_SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array', items: ITEM_SCHEMA } },
  required: ['items'],
}

/** Consigne commune : garder les unités de l'utilisateur. */
const UNITS_RULE =
  'Quand la quantité se compte en unités naturelles (« 2 œufs », « un café », « 3 tranches de jambon », « 1 c. à soupe d’huile »), ' +
  'renseigne count (le nombre d’unités) et unit (poids réaliste d’une unité), et grams = count × poids d’une unité : 2 œufs = 2 × 1 œuf de 60 g, jamais 200 g. ' +
  'Sinon, omets count et unit.'

const MEAL_SYSTEM =
  'Tu es un diététicien qui estime le contenu d’un repas. Décompose-le en aliments distincts ' +
  '(féculent, protéine, légumes, sauce, matière grasse de cuisson…). Pour chacun, estime la quantité ' +
  '(poids tel que mangé) et donne des valeurs pour 100 g réalistes, proches de la table Ciqual de l’Anses. ' +
  'Tiens compte des précisions de l’utilisateur (quantités, cuisson, huile). Noms en français. ' + UNITS_RULE

type RawItem = { name: string; grams: number; count?: number | null; unit?: RawUnit | null; per100g: RawNutrients }
type RawMeal = { items: RawItem[] }

function toItem(i: RawItem): MealItem {
  const unit = cleanUnit(i.unit)
  const count = i.count && i.count > 0 ? i.count : undefined
  // Avec une unité, le poids vient du nombre d'unités (garde « 2 œufs » exact).
  const grams = unit && count ? unit.grams * count : i.grams || 100
  return { name: i.name.trim(), grams: Math.max(1, Math.round(grams * 10) / 10), unit: count ? unit : undefined, per100g: cleanNutrients(i.per100g) }
}

const toItems = (r: RawMeal): MealItem[] => (r.items ?? []).filter((i) => i.name?.trim()).map(toItem)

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
  'Ignore les ingrédients sans apport (sel, poivre, eau, épices en très petite quantité). Noms en français. ' + UNITS_RULE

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

/* ---------- 5. Recette depuis un lien (Jow…) : lecture de la page par Claude (outil web fetch) ---------- */

export async function analyzeRecipeUrl(url: string, opts: AiOptions = {}): Promise<RecipeResult> {
  type Raw = RawMeal & { name?: string | null; servings?: number | null; found: boolean }
  const schema = { ...RECIPE_SCHEMA, properties: { found: { type: 'boolean', description: 'Faux si la page ne contient pas de recette lisible' }, ...RECIPE_SCHEMA.properties }, required: ['found', 'items'] }
  const r = await askClaudeFull<Raw>({
    system: RECIPE_SYSTEM + ' Lis la page avec l’outil web_fetch. Le nombre de portions est le nombre de couverts (ou personnes) pour lequel les quantités sont données.',
    parts: [{ text: `Récupère la recette à cette adresse : ${url}\nDonne son nom, le nombre de couverts et tous les ingrédients avec leurs quantités.` }],
    schema,
    webFetch: true,
    onStatus: opts.onStatus,
  })
  opts.onModel?.(r.model, false)
  if (!r.data.found || !r.data.items?.length)
    throw new AiError('other', 'Impossible de lire la recette sur cette page. Colle plutôt le texte de la recette.', `${CLAUDE_MODEL} · page sans recette lisible`)
  return {
    name: r.data.name?.trim() || undefined,
    servings: r.data.servings && r.data.servings > 0 ? Math.round(r.data.servings * 2) / 2 : undefined,
    items: toItems(r.data),
  }
}

/* ---------- 6. Portions types des aliments CIQUAL (en lot) ---------- */

export async function estimatePortions(foods: Array<{ code: string; name: string }>): Promise<Array<{ code: string; portions: Portion[] }>> {
  type Raw = { foods: Array<{ code: string; units: RawUnit[] }> }
  const r = await ask<Raw>({
    system:
      'Tu donnes les unités naturelles dans lesquelles on mange réellement chaque aliment en France, pour un adulte. ' +
      'Pour chaque aliment, 1 à 3 unités, la plus courante en premier : nom au singulier sans le nombre (« tasse », « œuf », « tranche », « pot », ' +
      '« c. à soupe », « dragée », « assiette », « portion »…), pluriel, poids réaliste d’une unité en g (en ml pour un liquide, ml = vrai). ' +
      'Exemples : café → tasse 150 ml, expresso 40 ml ; œuf → œuf 60 g ; banane → banane 120 g ; jambon → tranche 40 g ; yaourt → pot 125 g ; ' +
      'skyr → pot 150 g ; huile → c. à soupe 10 g ; chewing-gum → dragée 1,5 g ; pâtes cuites → assiette 200 g. N’utilise jamais « 100 g » comme unité. ' +
      'Garde le code de chaque aliment tel quel.',
    parts: [{ text: foods.map((f) => `${f.code} : ${f.name}`).join('\n') }],
    schema: {
      type: 'object',
      properties: {
        foods: {
          type: 'array',
          items: {
            type: 'object',
            properties: { code: { type: 'string' }, units: { type: 'array', items: UNIT_SCHEMA } },
            required: ['code', 'units'],
          },
        },
      },
      required: ['foods'],
    },
  }, {})
  const codes = new Set(foods.map((f) => f.code))
  return (r.foods ?? [])
    .filter((f) => codes.has(f.code))
    .map((f) => ({ code: f.code, portions: (f.units ?? []).map(cleanUnit).filter((u): u is Portion => !!u).slice(0, 3) }))
}

/* ---------- 7. « Que manger ? » : stock, puis propositions ---------- */

export async function readStock(input: { photos: Blob[]; text: string }, opts: AiOptions = {}): Promise<StockItem[]> {
  const parts: Part[] = []
  for (const p of input.photos) parts.push(await imagePart(p))
  parts.push({
    text: input.text.trim()
      ? `Voici aussi ma liste (courses, commande ou saisie rapide) :\n${input.text.trim()}`
      : 'Liste les aliments visibles sur ces photos.',
  })
  const r = await ask<{ items: Array<{ name: string; qty: string; grams: number; count: number }> }>({
    system:
      'Tu dresses l’inventaire alimentaire de l’utilisateur à partir de photos de son frigo ou de ses placards, et/ou d’une liste ' +
      '(commande Carrefour copiée du mail ou de l’appli, liste de courses Jow, saisie rapide). Donne chaque aliment une seule fois, avec un nom court et générique ' +
      'en français (« Blanc de poulet », « Riz basmati », « Skyr nature », « Courgettes ») et la quantité si elle est connue (« 500 g », « 6 », « 1 paquet », sinon chaîne vide). ' +
      'Multiplie par le nombre d’articles commandés (« 2 x Skyr 4 x 150 g » = 8 pots, 1200 g). ' +
      'grams = quantité totale en grammes (ml pour les liquides), 0 si inconnue ; count = nombre d’unités pour ce qui se compte (œufs, pots, yaourts, boîtes, fruits), 0 sinon. ' +
      'Ignore les produits non alimentaires (lessive, papier…), les prix et les frais de livraison. N’invente rien.',
    parts,
    schema: {
      type: 'object',
      properties: {
        items: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, qty: { type: 'string' }, grams: { type: 'number' }, count: { type: 'number' } }, required: ['name', 'qty', 'grams', 'count'] } },
      },
      required: ['items'],
    },
  }, opts)
  return (r.items ?? []).filter((i) => i.name?.trim()).map((i) => ({
    name: i.name.trim(), qty: i.qty?.trim() || undefined,
    // On suit les unités si elles se comptent, sinon le poids.
    count: i.count > 0 ? Math.round(i.count) : undefined,
    grams: !(i.count > 0) && i.grams > 0 ? Math.round(i.grams) : undefined,
  }))
}

export interface MealIdea {
  name: string
  minutes: number
  ingredients: MealItem[]
  steps: string[]
}

export interface MealIdeas {
  ideas: MealIdea[]
  /** Si le stock ne permet pas d'atteindre les protéines : explication, sinon vide. */
  proteinNote?: string
  /** Aliments à ajouter au stock pour y arriver. */
  toBuy: string[]
}

export interface IdeasContext {
  stock: StockItem[]
  /** Moment : « Déjeuner », « Dîner »… */
  moment: string
  training: boolean
  remaining: { kcal: number; protein: number; carbs: number; fat: number }
  habits: string[]
}

export async function suggestMeals(ctx: IdeasContext, opts: AiOptions = {}): Promise<MealIdeas> {
  const r0 = (n: number) => Math.round(n)
  const text = [
    `Moment : ${ctx.moment}. ${ctx.training ? 'Jour de séance de musculation.' : 'Jour de repos.'}`,
    `Il me reste pour la journée : ${r0(ctx.remaining.kcal)} kcal, ${r0(ctx.remaining.protein)} g de protéines, ${r0(ctx.remaining.carbs)} g de glucides, ${r0(ctx.remaining.fat)} g de lipides.`,
    `Mon stock : ${ctx.stock.map((s) => (s.qty ? `${s.name} (${s.qty})` : s.name)).join(', ')}.`,
    ctx.habits.length ? `Ce que je mange souvent : ${ctx.habits.join(', ')}.` : '',
    'Propose 3 plats pour ce repas.',
  ].filter(Boolean).join('\n')
  type Raw = { ideas: Array<{ name: string; minutes: number; ingredients: RawItem[]; steps: string[] }>; proteinNote: string; toBuy: string[] }
  const r = await ask<Raw>({
    system:
      'Tu es le coach nutrition d’un homme en sèche (perte de gras en gardant le muscle). Tu proposes exactement 3 plats pour le repas indiqué, ' +
      'faits uniquement avec les aliments de son stock, plus les basiques (sel, poivre, épices, herbes, huile, vinaigre, moutarde). ' +
      'Priorité aux protéines, puis assez de volume (légumes, féculents en quantité raisonnable) pour la satiété. ' +
      'Chaque plat doit coller au mieux à ce qu’il lui reste pour la journée, sans dépasser les kcal restantes (pour une collation, vise une petite part). ' +
      'Quantités réalistes en grammes, poids tel que pesé (cru si cuisiné). ' + UNITS_RULE + ' ' +
      'Valeurs pour 100 g proches de la table Ciqual de l’Anses. Préparation en 3 à 5 étapes courtes, temps total en minutes. ' +
      'Si le stock ne permet pas d’atteindre ses protéines restantes, explique-le en une phrase dans proteinNote et liste dans toBuy une liste de courses protéinées ciblée pour la semaine, 2 à 5 aliments avec la quantité ' +
      '(ex. « Skyr nature : 7 pots de 150 g », « Blanc de poulet : 600 g », « Œufs : 12 », « Thon au naturel : 3 boîtes », « Whey : 1 kg ») ; sinon proteinNote vide et toBuy vide. Tutoiement, français, noms de plats appétissants et courts.',
    parts: [{ text }],
    schema: {
      type: 'object',
      properties: {
        ideas: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              minutes: { type: 'number', description: 'Temps total de préparation en minutes' },
              ingredients: { type: 'array', items: ITEM_SCHEMA },
              steps: { type: 'array', items: { type: 'string' } },
            },
            required: ['name', 'minutes', 'ingredients', 'steps'],
          },
        },
        proteinNote: { type: 'string' },
        toBuy: { type: 'array', items: { type: 'string' } },
      },
      required: ['ideas', 'proteinNote', 'toBuy'],
    },
    temperature: 0.7,
  }, opts)
  return {
    ideas: (r.ideas ?? []).slice(0, 3).map((i) => ({
      name: i.name.trim(),
      minutes: Math.max(1, Math.round(i.minutes || 15)),
      ingredients: (i.ingredients ?? []).filter((x) => x.name?.trim()).map(toItem),
      steps: (i.steps ?? []).map((s) => s.trim()).filter(Boolean),
    })),
    proteinNote: r.proteinNote?.trim() || undefined,
    toBuy: (r.toBuy ?? []).map((s) => s.trim()).filter(Boolean),
  }
}

/* ---------- Carte de resto ---------- */

export interface MenuDish {
  name: string
  /** Section de la carte (Entrées, Plats…), si visible. */
  section: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  /** Astuces pour alléger (« sauce à part », « sans frites »…). */
  tips: string[]
}
export interface MenuAnalysis {
  dishes: MenuDish[]
  /** Indices (dans dishes) des 3 meilleurs choix, du meilleur au moins bon. */
  best: number[]
  /** Une phrase par meilleur choix : pourquoi il colle à ce qu'il reste. */
  why: string[]
}

/** Photos d'une carte de resto → plats estimés et 3 meilleurs choix pour ce qu'il reste aujourd'hui. */
export async function readMenu(photos: Blob[], ctx: { remaining: IdeasContext['remaining']; moment: string; training: boolean }, opts: AiOptions = {}): Promise<MenuAnalysis> {
  const parts: Part[] = []
  for (const p of photos) parts.push(await imagePart(p))
  const r0 = (n: number) => Math.round(n)
  parts.push({
    text:
      `Repas : ${ctx.moment}${ctx.training ? ' (jour de séance)' : ''}. Il me reste aujourd'hui : ${r0(ctx.remaining.kcal)} kcal, ` +
      `${r0(ctx.remaining.protein)} g de protéines, ${r0(ctx.remaining.carbs)} g de glucides, ${r0(ctx.remaining.fat)} g de lipides.`,
  })
  const r = await ask<MenuAnalysis>({
    system:
      'Tu aides un homme en sèche (perte de gras en gardant le muscle) à choisir au restaurant. À partir des photos de la carte, ' +
      'liste les plats principaux et les formules (pas les boissons ni les desserts sauf s’il n’y a rien d’autre), et estime pour chacun la portion ' +
      'servie habituellement en restaurant en France : kcal, protéines, glucides, lipides (estimations réalistes, plutôt hautes : huile, beurre, sauces). ' +
      'Donne 1 à 3 astuces concrètes par plat pour l’alléger (« sauce à part », « légumes au lieu des frites », « sans le pain »…). ' +
      'Classe ensuite les 3 meilleurs choix pour ce qu’il lui reste : priorité aux protéines, puis aux calories (rester dans le reste si possible). ' +
      'best = indices des plats dans la liste, why = une phrase courte par choix, en français, en le tutoyant. N’invente pas de plats absents de la carte.',
    parts,
    schema: {
      type: 'object',
      properties: {
        dishes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' }, section: { type: 'string' },
              kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' },
              tips: { type: 'array', items: { type: 'string' } },
            },
            required: ['name', 'section', 'kcal', 'protein', 'carbs', 'fat', 'tips'],
          },
        },
        best: { type: 'array', items: { type: 'integer' } },
        why: { type: 'array', items: { type: 'string' } },
      },
      required: ['dishes', 'best', 'why'],
    },
  }, opts)
  const dishes = (r.dishes ?? []).filter((d) => d.name?.trim() && d.kcal > 0)
  const best = (r.best ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < dishes.length).slice(0, 3)
  return { dishes, best, why: (r.why ?? []).slice(0, best.length) }
}

/* ---------- Bouton photo universel ---------- */

export type PhotoKind = 'plate' | 'label' | 'barcode' | 'menu' | 'stock'

/** Que montre la photo ? (assiette, étiquette nutritionnelle, code-barres, carte de resto, frigo/placard ou courses). */
export async function classifyPhoto(photo: Blob, opts: AiOptions = {}): Promise<{ kind: PhotoKind; barcode: string }> {
  const r = await ask<{ kind: PhotoKind; barcode: string }>({
    system:
      'Classe la photo dans une seule catégorie : plate = un plat, une assiette, un repas ou un aliment prêt à manger ; ' +
      'label = un tableau des valeurs nutritionnelles sur un emballage ; barcode = un code-barres de produit bien visible (sans tableau nutritionnel) ; ' +
      'menu = une carte ou un menu de restaurant ; stock = l’intérieur d’un frigo, d’un placard, des courses étalées ou un ticket de caisse. ' +
      'Si un code-barres est lisible, recopie ses chiffres dans barcode, sinon chaîne vide.',
    parts: [await imagePart(photo), { text: 'Quelle catégorie ?' }],
    schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['plate', 'label', 'barcode', 'menu', 'stock'] },
        barcode: { type: 'string' },
      },
      required: ['kind', 'barcode'],
    },
  }, { ...opts, preferLite: true })
  return { kind: r.kind, barcode: (r.barcode ?? '').replace(/\D/g, '') }
}
