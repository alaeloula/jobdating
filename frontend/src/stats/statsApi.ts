import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'

/**
 * Statistiques (STAT-01 à 04 ; plan T-60 v1.3, § 3). Le serveur calcule tout (même service que l'export) ;
 * cet écran ne fait qu'afficher ses réponses, sans rien recalculer ni additionner.
 *
 * Adresse (RG-FIL-03) : chaque filtre y est écrit (identifiants séparés par des virgules), avec l'onglet,
 * le raccourci, le tri, la page et l'apprenant ouvert. Clé de requête = TOUS les paramètres envoyés : une
 * réponse d'un ancien filtre n'est jamais présentée comme celle du nouveau (leçon de T-33).
 */
export type Tab = 'overview' | 'companies' | 'learners'
export type Quick = '' | 'sans_passage' | 'retenus'
export type Direction = 'asc' | 'desc'

export const ID_FILTERS = ['event_ids', 'company_ids', 'learner_ids', 'filiere_ids', 'campus_ids', 'class_ids', 'opportunity_ids'] as const
export type IdFilter = (typeof ID_FILTERS)[number]

export const OUTCOMES = [
  { value: 'retenu', label: 'Adéquat' },
  { value: 'a_l_etude', label: 'À l’étude' },
  { value: 'non_retenu', label: 'Non adéquat' },
  { value: 'none', label: 'Non renseignée' },
] as const
export const STATUSES = [
  { value: 'a_evaluer', label: 'À évaluer' },
  { value: 'evalue', label: 'Évalué' },
] as const

export const COMPANY_SORTS = ['name', 'passages', 'retained', 'considering', 'rejected', 'no_outcome', 'to_evaluate', 'learners', 'retained_learners', 'interested_learners'] as const
export const LEARNER_SORTS = ['name', 'passages', 'companies', 'retained_by', 'cv', 'account'] as const

/**
 * Identifiants gardés TELS QU'ÉCRITS (texte), quelle que soit leur longueur (revue du code T-60, constat 3) :
 * jamais convertis en nombre ni retirés en silence ; le serveur juge (aucun résultat, ou erreur affichée).
 */
export type StatsState = Record<IdFilter, string[]> & {
  outcomes: string[]
  statuses: string[]
  tab: Tab
  quick: Quick
  sort: string
  direction: Direction | ''
  page: number
  /** Apprenant ouvert dans le volet de détail. */
  learner: string | null
  /** Entreprise ouverte dans le volet de détail (« Par entreprise »). */
  company: string | null
  /** Présentation de la vue globale : schéma (barres) ou graphiques. */
  display: 'schema' | 'charts'
}

export const EMPTY_STATE: StatsState = {
  event_ids: [], company_ids: [], learner_ids: [], filiere_ids: [], campus_ids: [], class_ids: [], opportunity_ids: [],
  outcomes: [], statuses: [], tab: 'overview', quick: '', sort: '', direction: '', page: 1, learner: null, company: null, display: 'schema',
}

const POSITIVE_ID = /^[1-9]\d*$/
const ids = (value: string | null): string[] => [...new Set((value ?? '').split(',').filter((v) => POSITIVE_ID.test(v)))]
const oneId = (value: string | null): string | null => (value !== null && POSITIVE_ID.test(value) ? value : null)
const among = (value: string | null, allowed: readonly string[]): string[] =>
  [...new Set((value ?? '').split(',').filter((v) => allowed.includes(v)))]

/** Lecture de l'adresse : toute valeur inconnue ou mal formée est ignorée. */
export function stateFrom(params: URLSearchParams): StatsState {
  const tab = params.get('tab')
  const quick = params.get('quick')
  const direction = params.get('direction')
  const page = Number(params.get('page'))
  const state: StatsState = {
    ...EMPTY_STATE,
    outcomes: among(params.get('outcomes'), OUTCOMES.map((o) => o.value)),
    statuses: among(params.get('statuses'), STATUSES.map((s) => s.value)),
    tab: tab === 'companies' || tab === 'learners' ? tab : 'overview',
    quick: quick === 'sans_passage' || quick === 'retenus' ? quick : '',
    direction: direction === 'asc' || direction === 'desc' ? direction : '',
    page: Number.isInteger(page) && page > 1 ? page : 1,
    learner: oneId(params.get('learner')),
    company: oneId(params.get('company')),
    display: params.get('affichage') === 'graphiques' ? 'charts' : 'schema',
  }
  for (const key of ID_FILTERS) state[key] = ids(params.get(key))
  const sorts: readonly string[] = state.tab === 'companies' ? COMPANY_SORTS : state.tab === 'learners' ? LEARNER_SORTS : []
  state.sort = sorts.includes(params.get('sort') ?? '') ? (params.get('sort') as string) : ''
  if (state.tab !== 'companies') state.company = null
  if (state.tab !== 'overview') state.display = 'schema'
  if (state.tab !== 'learners') {
    state.quick = ''
    state.page = 1
    state.learner = null
  }
  return state
}

/** Adresse de l'écran : seulement les valeurs renseignées, dans un ordre stable. */
export function addressFrom(state: StatsState): string {
  const params = new URLSearchParams()
  if (state.tab !== 'overview') params.set('tab', state.tab)
  for (const key of ID_FILTERS) if (state[key].length) params.set(key, state[key].join(','))
  if (state.outcomes.length) params.set('outcomes', state.outcomes.join(','))
  if (state.statuses.length) params.set('statuses', state.statuses.join(','))
  if (state.tab === 'learners' && state.quick) params.set('quick', state.quick)
  if (state.tab !== 'overview' && state.sort) params.set('sort', state.sort)
  if (state.tab !== 'overview' && state.direction) params.set('direction', state.direction)
  if (state.tab === 'learners' && state.page > 1) params.set('page', String(state.page))
  if (state.tab === 'learners' && state.learner) params.set('learner', state.learner)
  if (state.tab === 'companies' && state.company) params.set('company', state.company)
  if (state.tab === 'overview' && state.display === 'charts') params.set('affichage', 'graphiques')
  const text = params.toString().replaceAll('%2C', ',')
  return text ? `?${text}` : ''
}

/** Un filtre (hors événement par défaut) ou un raccourci est actif : « Réinitialiser » a un sens. */
export function hasFilters(state: StatsState): boolean {
  return ID_FILTERS.some((key) => state[key].length > 0) || state.outcomes.length > 0 || state.statuses.length > 0 || state.quick !== ''
}

/** Paramètres de filtre pour l'API (`event_ids[]=1&…`), communs à toutes les vues. */
export function filterParams(state: StatsState): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of ID_FILTERS) state[key].forEach((id) => params.append(`${key}[]`, String(id)))
  state.outcomes.forEach((o) => params.append('outcomes[]', o))
  state.statuses.forEach((s) => params.append('statuses[]', s))
  return params
}

function query(params: URLSearchParams): string {
  const text = params.toString()
  return text ? `?${text}` : ''
}

// ------------------------------------------------------------------ Réponses du serveur

export interface FilterPart {
  key: string
  label: string
  values: string[]
}

interface Base {
  filters: FilterPart[]
  event_ids: number[]
}

export interface Counters {
  passages: number
  evaluated: number
  to_evaluate: number
  retained: number
  considering: number
  rejected: number
  no_outcome: number
  learners: number
  companies: number
  retained_learners: number
  interested_learners: number
  evaluation_rate: number | null
  retained_passages: number
  interested_passages: number
  enrolled_learners: number
  participating_companies: number
}

export interface Level {
  key: string
  label: string
  average: number | null
  count: number
  distribution: { level: number; label: string; passages: number }[]
}

export interface Overview extends Base {
  counters: Counters
  outcomes: { key: string; label: string; passages: number }[]
  opportunities: { id: number; label: string; passages: number }[]
  levels: Level[]
  tags: { strengths: { id: number; label: string; passages: number }[]; improvements: { id: number; label: string; passages: number }[] }
  by_filiere: { id: number; label: string; passages: number; learners: number }[]
  by_campus: { id: number; label: string; passages: number; learners: number }[]
  by_event: { id: number; label: string; date: string; passages: number; learners: number; companies: number }[]
  top_companies: { id: number; name: string; passages: number; learners: number }[]
  top_learners: { id: number; first_name: string; last_name: string; passages: number; companies: number }[]
}

export interface CompanyRow {
  id: number
  name: string
  passages: number
  evaluated: number
  to_evaluate: number
  retained: number
  considering: number
  rejected: number
  no_outcome: number
  learners: number
  retained_learners: number
  interested_learners: number
}

export interface CompanyStats extends Base {
  rows: CompanyRow[]
  total: Counters
  sort: string
  direction: Direction
}

export type Account = 'actif' | 'desactive' | 'supprime'

export interface LearnerStatsRow {
  id: number
  first_name: string
  last_name: string
  campus: string
  class: string
  filiere: string
  passages: number
  companies: number
  retained_by: number
  retained_passages: number
  has_cv: boolean
  account: Account
}

export interface LearnerStats extends Base {
  quick: Quick | null
  quick_counts: { all: number; sans_passage: number; retenus: number }
  sort: string
  direction: Direction
  data: LearnerStatsRow[]
  page: number
  per_page: number
  total: number
  last_page: number
}

export interface PassageDetail {
  id: number
  company: { id: number; name: string }
  event: { id: number; name: string }
  started_at: string
  start_time_known?: boolean
  status: 'a_evaluer' | 'evalue'
  outcome: string | null
  outcome_label: string
  opportunities: string[]
  levels: { key: string; label: string; value: number | null; value_label: string | null }[]
  strengths: string[]
  improvements: string[]
  comment: string | null
  followup_requested: boolean
}

export interface LearnerDetail {
  learner: LearnerStatsRow
  companies: { id: number; name: string; passages: number }[]
  passages: PassageDetail[]
  events_without_passage: { id: number; name: string; date: string }[]
}

export interface CompanyDetail {
  company: { id: number; name: string }
  passages: number
  learners: {
    id: number
    first_name: string
    last_name: string
    campus: string
    filiere: string
    account: Account
    retained: boolean
    passages: { id: number; event: string; started_at: string; start_time_known?: boolean; status: 'a_evaluer' | 'evalue'; outcome: string | null; outcome_label: string }[]
  }[]
}

export interface Option {
  id: number
  label: string
}

export interface StatsOptions {
  events: (Option & { date: string; current: boolean; archived: boolean })[]
  companies: Option[]
  filieres: Option[]
  campuses: Option[]
  classes: Option[]
  opportunities: Option[]
}

// ------------------------------------------------------------------ Lectures

export const STATS_KEY = ['stats'] as const

export function overviewUrl(state: StatsState): string {
  return `/stats/overview${query(filterParams(state))}`
}

export function companiesUrl(state: StatsState): string {
  const params = filterParams(state)
  if (state.sort) params.set('sort', state.sort)
  if (state.direction) params.set('direction', state.direction)
  return `/stats/companies${query(params)}`
}

export function learnersUrl(state: StatsState): string {
  const params = filterParams(state)
  if (state.quick) params.set('quick', state.quick)
  if (state.sort) params.set('sort', state.sort)
  if (state.direction) params.set('direction', state.direction)
  if (state.page > 1) params.set('page', String(state.page))
  return `/stats/learners${query(params)}`
}

/**
 * Export (plan T-61 v1.4, décisions 2 à 4) : MÊMES filtres que les lectures de l'écran (`filterParams`),
 * raccourci et tri de l'onglet affiché ; jamais de page (le fichier contient toute la sélection).
 * CSV : la vue de l'onglet (Vue globale → détail des passages).
 */
export function exportUrl(state: StatsState, format: 'xlsx' | 'csv', shownEventIds?: number[]): string {
  const params = filterParams(state)
  params.set('format', format)
  // Sans événement choisi : l'événement courant AFFICHÉ (ou « none ») ; le serveur refuse (409) s'il a changé
  // depuis (2e contre-revue du code T-61, constat 2).
  if (state.event_ids.length === 0 && shownEventIds) params.set('current_event_id', shownEventIds.length ? String(shownEventIds[0]) : 'none')
  if (format === 'csv') params.set('view', state.tab === 'overview' ? 'passages' : state.tab)
  if (state.tab !== 'overview') params.set('tab', state.tab)
  if (state.tab === 'learners' && state.quick) params.set('quick', state.quick)
  if (state.tab !== 'overview' && state.sort) params.set('sort', state.sort)
  if (state.tab !== 'overview' && state.direction) params.set('direction', state.direction)
  return `/stats/export${query(params)}`
}

/** Permissions exigées par export (tableau 2.4 du plan T-61 ; le serveur les vérifie de toute façon). */
export const EXPORT_PERMISSIONS: Record<'complet' | 'passages' | 'companies' | 'learners', string[]> = {
  complet: ['exports.create', 'dashboard.global', 'stats.companies', 'stats.learners', 'evaluations.view'],
  passages: ['exports.create', 'dashboard.global', 'stats.learners', 'evaluations.view'],
  companies: ['exports.create', 'stats.companies'],
  learners: ['exports.create', 'stats.learners'],
}

export function companyUrl(id: string, state: StatsState): string {
  return `/stats/companies/${id}${query(filterParams(state))}`
}

export function learnerUrl(id: string, state: StatsState): string {
  return `/stats/learners/${id}${query(filterParams(state))}`
}

/** Une lecture par vue ; la clé est l'adresse complète envoyée au serveur. */
/**
 * Lecture des statistiques. Relue par l'actualisation automatique (plan T-62 v1.3, § 3.2) : ni nouvelle
 * tentative interne, ni relecture au retour du réseau, hors du contrôle commun ; annulable (signal).
 */
export function useStats<T>(url: string, enabled = true) {
  // `networkMode: 'always'` : jamais mise en pause hors ligne puis relancée seule au retour du réseau, hors du
  // contrôle commun (contre-revue 1 du code T-62, constat 5) ; hors ligne, l'échec est immédiat et signalé.
  return useQuery({ queryKey: [...STATS_KEY, url], queryFn: async ({ signal }) => apiRequest<T>(url, { signal }), enabled, retry: false, refetchOnReconnect: false, networkMode: 'always' })
}

export const STATS_OPTIONS_KEY = [...STATS_KEY, 'options'] as const

export function useStatsOptions(enabled = true) {
  return useQuery({ queryKey: STATS_OPTIONS_KEY, queryFn: async ({ signal }) => apiRequest<StatsOptions>('/stats/options', { signal }), staleTime: 60_000, enabled })
}

/** Événement de repli du tableau de bord (décision 8) : date la plus récente, archives comprises, puis plus grand identifiant. */
export function latestEvent(events: StatsOptions['events'] | undefined): StatsOptions['events'][number] | null {
  if (!events || events.length === 0) return null
  return [...events].sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1))[0]
}

/**
 * Recherche d'apprenants (20 au plus) parmi les inscrits des événements choisis, réduite par les filtres
 * filière, campus et classe ; libellés des identifiants déjà choisis, même hors de ces critères.
 */
export function useLearnerOptions(search: string, state: StatsState, enabled: boolean) {
  const selected = state.learner_ids
  const params = new URLSearchParams()
  for (const key of ['event_ids', 'filiere_ids', 'campus_ids', 'class_ids'] as const) state[key].forEach((id) => params.append(`${key}[]`, String(id)))
  if (search.trim()) params.set('search', search.trim())
  selected.forEach((id) => params.append('ids[]', String(id)))
  const url = `/stats/learner-options${query(params)}`
  return useQuery({
    queryKey: [...STATS_KEY, url],
    queryFn: async () => apiRequest<{ data: Option[]; selected: Option[] }>(url),
    enabled,
    staleTime: 30_000,
  })
}

// ------------------------------------------------------------------ Mise en forme

export function percent(value: number | null): string {
  return value === null ? '—' : `${String(value).replace('.', ',')} %`
}

export function average(value: number | null): string {
  return value === null ? '—' : value.toFixed(1).replace('.', ',')
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n > 1 ? many : one}`
}

export const ACCOUNT_LABELS: Record<Account, string> = { actif: 'Compte actif', desactive: 'Compte désactivé', supprime: 'Compte supprimé' }
