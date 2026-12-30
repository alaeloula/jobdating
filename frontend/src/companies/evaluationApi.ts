import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'

/**
 * Grille d'évaluation (ENT-05, plan T-31 v1.2). Libellés FIXES validés (PC-23, décision 9) : mêmes
 * valeurs que `App\Models\Evaluation` côté serveur. Opportunités et étiquettes viennent des référentiels.
 */
export type Outcome = 'retenu' | 'a_l_etude' | 'non_retenu'
export type LevelField = 'level_technical' | 'level_communication' | 'level_motivation' | 'level_fit'
export type SetField = 'strength_ids' | 'improvement_ids'

export const OUTCOMES: { value: Outcome; label: string; help: string }[] = [
  { value: 'retenu', label: 'Adéquat', help: 'Souhaite poursuivre : entretien suivant, test ou proposition' },
  { value: 'a_l_etude', label: 'À l’étude', help: 'Profil intéressant, décision après comparaison' },
  { value: 'non_retenu', label: 'Non adéquat', help: 'Pas de suite pour le moment' },
]

export const OUTCOMES_WITH_OPPORTUNITIES: Outcome[] = ['retenu', 'a_l_etude']

/** Critères : libellé, niveaux complets (1 à 4) et libellés courts (mobile, maquette 05). */
export const CRITERIA: { field: LevelField; label: string; levels: string[]; short: string[] }[] = [
  { field: 'level_technical', label: 'Compétences techniques', levels: ['Insuffisantes pour nos besoins', 'Bases à consolider', 'Opérationnel avec accompagnement', 'Autonome'], short: ['Insuffisant', 'À consolider', 'Opérationnel', 'Autonome'] },
  { field: 'level_communication', label: 'Communication', levels: ['Difficile à suivre', 'Correcte', 'Claire et structurée', 'Très convaincante'], short: ['Difficile', 'Correcte', 'Claire', 'Convaincante'] },
  { field: 'level_motivation', label: 'Motivation pour l’entreprise', levels: ['Faible', 'Moyenne', 'Réelle', 'Très forte, s’est renseigné sur l’entreprise'], short: ['Faible', 'Moyenne', 'Réelle', 'Très forte'] },
  { field: 'level_fit', label: 'Adéquation au poste', levels: ['Faible', 'Partielle', 'Bonne', 'Excellente'], short: ['Faible', 'Partielle', 'Bonne', 'Excellente'] },
]

export const COMMENT_MAX = 2000

/** Texte libre de l'opportunité « Autre » (T-65, DECISIONS 16/12). */
export const OPPORTUNITY_OTHER_MAX = 150

export interface RefItem {
  id: number
  label: string
  active?: boolean
  /** Opportunité « Autre » (clé fixe côté serveur) : ouvre un texte libre. */
  is_other?: boolean
}

export interface Recruiter {
  id: number
  name: string | null
  email: string | null
  phone: string | null
  job_title: string | null
}

/** Évaluation telle que le serveur la renvoie (liste blanche). */
export interface Evaluation {
  outcome: Outcome | null
  level_technical: number | null
  level_communication: number | null
  level_motivation: number | null
  level_fit: number | null
  comment: string | null
  /** Opportunité envisagée : un seul choix depuis T-65. */
  opportunity: RefItem | null
  opportunity_other: string | null
  strengths: RefItem[]
  improvements: RefItem[]
  followup_requested: boolean
  recruiter: Recruiter | null
  updated_at: string
}

/** Valeurs de travail de l'écran : une entrée par rubrique envoyée au serveur. */
export interface GridValues {
  outcome: Outcome | null
  level_technical: number | null
  level_communication: number | null
  level_motivation: number | null
  level_fit: number | null
  comment: string
  opportunity_id: number | null
  /** Texte de « Autre » ; '' = aucun (envoyé comme effacement). */
  opportunity_other: string
  strength_ids: number[]
  improvement_ids: number[]
  followup_requested: boolean
  recruiter_id: number | null
}

export type GridField = keyof GridValues

export function valuesOf(e: Evaluation | null): GridValues {
  return {
    outcome: e?.outcome ?? null,
    level_technical: e?.level_technical ?? null,
    level_communication: e?.level_communication ?? null,
    level_motivation: e?.level_motivation ?? null,
    level_fit: e?.level_fit ?? null,
    comment: e?.comment ?? '',
    opportunity_id: e?.opportunity?.id ?? null,
    opportunity_other: e?.opportunity_other ?? '',
    strength_ids: e?.strengths.map((o) => o.id) ?? [],
    improvement_ids: e?.improvements.map((o) => o.id) ?? [],
    followup_requested: e?.followup_requested ?? false,
    recruiter_id: e?.recruiter?.id ?? null,
  }
}

/** Deux valeurs de rubrique identiques (ensembles comparés sans ordre). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i])
  }
  return a === b
}

/** Rubriques de l'API par bloc : une dépendance ne se sépare jamais de son parent. */
const BLOCKS: { values: GridField[]; keys: (keyof Evaluation)[] }[] = [
  { values: ['outcome', 'opportunity_id', 'opportunity_other'], keys: ['outcome', 'opportunity', 'opportunity_other'] },
  { values: ['followup_requested', 'recruiter_id'], keys: ['followup_requested', 'recruiter'] },
  { values: ['level_technical'], keys: ['level_technical'] },
  { values: ['level_communication'], keys: ['level_communication'] },
  { values: ['level_motivation'], keys: ['level_motivation'] },
  { values: ['level_fit'], keys: ['level_fit'] },
  { values: ['comment'], keys: ['comment'] },
  { values: ['strength_ids'], keys: ['strengths'] },
  { values: ['improvement_ids'], keys: ['improvements'] },
]

/**
 * Lecture `read` dont la réponse peut dater d'avant une sauvegarde confirmée entre-temps : les blocs changés par
 * cette sauvegarde (`before` → `now`) sont gardés, tout le reste vient de la lecture (autre session comprise).
 */
export function keepConfirmed(read: Evaluation | null, before: Evaluation | null, now: Evaluation | null): Evaluation | null {
  if (now === null) return read
  const [was, is] = [valuesOf(before), valuesOf(now)]
  const kept = BLOCKS.filter((b) => b.values.some((f) => !sameValue(was[f], is[f]))).flatMap((b) => b.keys)
  if (kept.length === 0) return read
  return { ...(read ?? now), ...Object.fromEntries(kept.map((key) => [key, now[key]])) }
}

export interface EvaluationOptions {
  opportunities: RefItem[]
  strengths: RefItem[]
  improvements: RefItem[]
  recruiters: Recruiter[]
  last_recruiter_id: number | null
}

export const evaluationOptionsKey = ['evaluation-options'] as const

export function useEvaluationOptions(enabled: boolean) {
  return useQuery({
    queryKey: evaluationOptionsKey,
    queryFn: async () => (await apiRequest<{ data: EvaluationOptions }>('/me/evaluation-options')).data,
    enabled,
    retry: false,
  })
}

export interface SaveResponse {
  data: Evaluation | null
  saved_at: string
  replayed: boolean
}

/** `learnerId` : apprenant AFFICHÉ ; le serveur refuse si l'administration l'a changé entre-temps (T-43). */
export function saveEvaluation(passageId: number, saveId: string, changes: Partial<GridValues>, learnerId: number): Promise<SaveResponse> {
  return apiRequest<SaveResponse>(`/me/passages/${passageId}/evaluation`, { method: 'PATCH', body: { ...changes, save_id: saveId, shown_learner_id: learnerId } })
}

export async function addRecruiter(body: { name: string; email: string; phone: string; job_title: string }): Promise<Recruiter> {
  return (await apiRequest<{ data: Recruiter }>('/me/recruiters', { method: 'POST', body })).data
}

/** Libellés connus des valeurs choisies (opportunités, étiquettes), par rubrique. */
export interface SavedLabels {
  opportunities: RefItem[]
  strengths: RefItem[]
  improvements: RefItem[]
}

/** Libellés portés par une évaluation (opportunité unique depuis T-65). */
export function labelsOf(e: Evaluation | null): SavedLabels | null {
  return e ? { opportunities: e.opportunity ? [e.opportunity] : [], strengths: e.strengths, improvements: e.improvements } : null
}

/**
 * Carnet des libellés (seconde vérification T-31, constat 2) : réunit les éléments déjà vus, par
 * identifiant ; une relecture plus récente met à jour un libellé ou son état actif, mais ne retire jamais un
 * élément du carnet, pour qu'une valeur encore choisie dans la grille reste visible et retirable.
 */
export function mergeLabels(book: SavedLabels, evaluation: SavedLabels | null): SavedLabels {
  if (!evaluation) return book
  const merge = (known: RefItem[], fresh: RefItem[]) => {
    const byId = new Map(known.map((i) => [i.id, i]))
    for (const item of fresh) byId.set(item.id, item)
    return [...byId.values()]
  }
  return {
    opportunities: merge(book.opportunities, evaluation.opportunities),
    strengths: merge(book.strengths, evaluation.strengths),
    improvements: merge(book.improvements, evaluation.improvements),
  }
}

export const EMPTY_LABELS: SavedLabels = { opportunities: [], strengths: [], improvements: [] }
