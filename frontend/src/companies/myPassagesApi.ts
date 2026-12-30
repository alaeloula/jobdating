import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import type { AdminMentionValue } from '../lib/AdminMention'
import type { PassageStatus } from './passagesApi'

/**
 * « Mes passages » et résumé du tableau de bord (ENT-01, ENT-07 ; plan T-33 v1.2, § 3.1). Le serveur reste
 * juge du périmètre (entreprise, événement courant, annulés exclus) et du comptage (RG-STAT-01 et 02).
 */
export type Phase = 'before' | 'day' | 'after'

export interface PassageContext {
  state: 'open' | 'not_participating'
  event: { id: number; name: string; date: string; location: string } | null
  placement: { floor: string | null; table_label: string | null } | null
  phase: Phase | null
  can_write: boolean
  counts: { passages: number; learners: number; to_evaluate: number }
}

interface Ref {
  id: number
  label: string
}

export interface RowLearner {
  id: number
  first_name: string
  last_name: string
  filiere: Ref
  campus: Ref
}

export interface PassageRow {
  id: number
  status: Exclude<PassageStatus, 'annule'>
  started_at: string
  start_time_known?: boolean
  admin_mention?: AdminMentionValue
  ended_at: string | null
  /** Rang parmi toutes les rencontres non annulées du couple (décision 10). */
  number: number
  learner: RowLearner
  outcome: { value: string; label: string } | null
  opportunities: string[]
}

export interface LearnerRow {
  learner: RowLearner
  meetings: number
  last: { id: number; started_at: string; start_time_known?: boolean; status: Exclude<PassageStatus, 'annule'>; number: number }
}

export type PassageList = PassageContext & { tabs: { all: number; a_evaluer: number; evalue: number } } & (
    | { view: 'passages'; data: PassageRow[] }
    | { view: 'learners'; data: LearnerRow[] }
  )

export type PassageSummary = PassageContext & { recent: PassageRow[] }

export interface PassageFilters {
  status: '' | 'a_evaluer' | 'evalue'
  filiere_id: string
  campus_id: string
  outcome: '' | 'retenu' | 'a_l_etude' | 'non_retenu' | 'none'
  view: 'passages' | 'learners'
}

export const EMPTY_FILTERS: PassageFilters = { status: '', filiere_id: '', campus_id: '', outcome: '', view: 'passages' }

/** Paramètres d'adresse (et de requête) : seulement les valeurs renseignées, dans un ordre stable. */
export function passagesQuery(filters: PassageFilters): string {
  const params = new URLSearchParams()
  for (const key of ['status', 'filiere_id', 'campus_id', 'outcome'] as const) {
    if (filters[key]) params.set(key, filters[key])
  }
  if (filters.view === 'learners') params.set('view', 'learners')
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** Export de « Mes passages » (ENT-09, T-61) : mêmes paramètres que la liste, plus le format. */
export function passagesExportUrl(filters: PassageFilters, format: 'xlsx' | 'csv', shownEventId: number | null): string {
  const params = new URLSearchParams(passagesQuery(filters).slice(1))
  params.set('format', format)
  // Événement courant de la liste affichée : refus (409) s'il a changé depuis (2e contre-revue, constat 2).
  params.set('current_event_id', shownEventId === null ? 'none' : String(shownEventId))
  return `/me/passages/export?${params.toString()}`
}

export function filtersFrom(params: URLSearchParams): PassageFilters {
  const pick = <T extends string>(value: string | null, allowed: readonly T[]): T | '' => (allowed.includes(value as T) ? (value as T) : '')
  const id = (value: string | null) => (value && /^[1-9]\d*$/.test(value) ? value : '')
  return {
    status: pick(params.get('status'), ['a_evaluer', 'evalue'] as const),
    filiere_id: id(params.get('filiere_id')),
    campus_id: id(params.get('campus_id')),
    outcome: pick(params.get('outcome'), ['retenu', 'a_l_etude', 'non_retenu', 'none'] as const),
    view: params.get('view') === 'learners' ? 'learners' : 'passages',
  }
}

export const MY_PASSAGES_KEY = ['my-passages'] as const
export const PASSAGES_SUMMARY_KEY = ['my-passages-summary'] as const

/** Liste : la clé contient TOUS les filtres et la vue (une réponse d'un ancien filtre ne s'affiche jamais). */
export function useMyPassages(filters: PassageFilters) {
  const query = passagesQuery(filters)
  return useQuery({
    queryKey: [...MY_PASSAGES_KEY, query],
    queryFn: async () => apiRequest<PassageList>(`/me/passages${query}`),
    placeholderData: keepPreviousData,
  })
}

/** Résumé SANS filtre : tableau de bord, pastille du menu, rappel sur « Apprenants ». */
export function usePassagesSummary(enabled = true) {
  return useQuery({
    queryKey: PASSAGES_SUMMARY_KEY,
    queryFn: async () => apiRequest<PassageSummary>('/me/passages/summary'),
    enabled,
  })
}

/** Libellé d'ouverture d'un passage existant (T-32, plan T-33 décision 8) : jamais de création. */
export function passageActionLabel(status: 'a_evaluer' | 'evalue', canWrite: boolean, short = false): string {
  if (status === 'a_evaluer') return canWrite ? 'Compléter' : 'Voir le passage'
  if (!canWrite) return 'Voir l’évaluation'
  return short ? 'Modifier' : 'Modifier l’évaluation'
}

/** « 2e entretien » (maquette entreprise-ordi-04). */
export function rankLabel(number: number): string {
  return number === 1 ? '1er entretien' : `${number}e entretien`
}

/** Suite envisagée et opportunités : « Adéquat · Stage fictif », ou « — ». */
export function outcomeText(row: Pick<PassageRow, 'outcome' | 'opportunities'>): string {
  if (!row.outcome) return '—'
  return [row.outcome.label, ...row.opportunities].join(' · ')
}
