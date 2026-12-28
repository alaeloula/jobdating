import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import type { AdminMentionValue } from '../lib/AdminMention'

/**
 * Suivi des passages par l'équipe CME (T-44 ; plan v1.2, § 3). Le serveur calcule tout (même requête que
 * l'export) ; l'écran affiche ses réponses. Filtres, tri, page et passage ouvert sont gardés dans l'adresse ;
 * clé de requête = TOUS les paramètres envoyés (une réponse d'un ancien filtre n'est jamais montrée).
 */
export const FOLLOW_UPS_KEY = ['follow-ups'] as const

export const ID_FILTERS = ['event_ids', 'opportunity_type_ids', 'company_ids', 'filiere_ids', 'campus_ids'] as const
export type IdFilter = (typeof ID_FILTERS)[number]

export const STATUSES = [
  { value: 'en_cours', label: 'En cours' },
  { value: 'concluant', label: 'Concluant' },
  { value: 'abandonne', label: 'Abandonné' },
] as const
export type StatusValue = (typeof STATUSES)[number]['value']

export const DAY_CHOICES = [
  { value: 'retenu', label: 'Adéquat' },
  { value: 'a_l_etude', label: 'À l’étude' },
  { value: 'non_retenu', label: 'Non adéquat' },
  { value: 'none', label: 'Non renseigné' },
  { value: 'annule', label: 'Abandonné (annulé)' },
] as const

export const YES_NO = [
  { value: 'oui', label: 'Oui' },
  { value: 'non', label: 'Non' },
] as const

export const SORTS = ['date', 'learner', 'company', 'status'] as const
export type Sort = (typeof SORTS)[number]

/** Longueur maximale d'un commentaire (décision 6 ; vérifiée aussi par le serveur). */
export const COMMENT_MAX = 2000

export type FollowUpState = Record<IdFilter, string[]> & {
  statuses: string[]
  day_choices: string[]
  followup: '' | 'oui' | 'non'
  with_comments: '' | 'oui' | 'non'
  sort: Sort | ''
  direction: 'asc' | 'desc' | ''
  page: number
  /** Passage ouvert dans la fenêtre de détail. */
  passage: string | null
}

export const EMPTY_STATE: FollowUpState = {
  event_ids: [], opportunity_type_ids: [], company_ids: [], filiere_ids: [], campus_ids: [],
  statuses: [], day_choices: [], followup: '', with_comments: '', sort: '', direction: '', page: 1, passage: null,
}

const POSITIVE_ID = /^[1-9]\d*$/
const ids = (value: string | null): string[] => [...new Set((value ?? '').split(',').filter((v) => POSITIVE_ID.test(v)))]
const among = (value: string | null, allowed: readonly string[]): string[] => [...new Set((value ?? '').split(',').filter((v) => allowed.includes(v)))]
const yesNo = (value: string | null): '' | 'oui' | 'non' => (value === 'oui' || value === 'non' ? value : '')

/** Lecture de l'adresse : toute valeur inconnue ou mal formée est ignorée. */
export function stateFrom(params: URLSearchParams): FollowUpState {
  const page = Number(params.get('page'))
  const sort = params.get('sort') ?? ''
  const direction = params.get('direction')
  const passage = params.get('passage')
  const state: FollowUpState = {
    ...EMPTY_STATE,
    statuses: among(params.get('statuses'), STATUSES.map((s) => s.value)),
    day_choices: among(params.get('day_choices'), DAY_CHOICES.map((c) => c.value)),
    followup: yesNo(params.get('followup')),
    with_comments: yesNo(params.get('with_comments')),
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as Sort) : '',
    direction: direction === 'asc' || direction === 'desc' ? direction : '',
    page: Number.isInteger(page) && page > 1 ? page : 1,
    passage: passage !== null && POSITIVE_ID.test(passage) ? passage : null,
  }
  for (const key of ID_FILTERS) state[key] = ids(params.get(key))
  return state
}

/** Adresse de l'écran : seulement les valeurs renseignées, dans un ordre stable. */
export function addressFrom(state: FollowUpState): string {
  const params = new URLSearchParams()
  for (const key of ID_FILTERS) if (state[key].length) params.set(key, state[key].join(','))
  if (state.statuses.length) params.set('statuses', state.statuses.join(','))
  if (state.day_choices.length) params.set('day_choices', state.day_choices.join(','))
  if (state.followup) params.set('followup', state.followup)
  if (state.with_comments) params.set('with_comments', state.with_comments)
  if (state.sort) params.set('sort', state.sort)
  if (state.direction) params.set('direction', state.direction)
  if (state.page > 1) params.set('page', String(state.page))
  if (state.passage) params.set('passage', state.passage)
  const text = params.toString().replaceAll('%2C', ',')
  return text ? `?${text}` : ''
}

export function hasFilters(state: FollowUpState): boolean {
  return ID_FILTERS.some((k) => state[k].length > 0) || state.statuses.length > 0 || state.day_choices.length > 0 || state.followup !== '' || state.with_comments !== ''
}

/** Filtres et tri envoyés à l'API (liste ET export : même sélection, même ordre). */
function selectionParams(state: FollowUpState): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of ID_FILTERS) state[key].forEach((id) => params.append(`${key}[]`, id))
  state.statuses.forEach((s) => params.append('statuses[]', s))
  state.day_choices.forEach((c) => params.append('day_choices[]', c))
  if (state.followup) params.set('followup', state.followup)
  if (state.with_comments) params.set('with_comments', state.with_comments)
  if (state.sort) params.set('sort', state.sort)
  if (state.direction) params.set('direction', state.direction)
  return params
}

const query = (params: URLSearchParams) => (params.toString() ? `?${params.toString()}` : '')

export function listUrl(state: FollowUpState): string {
  const params = selectionParams(state)
  if (state.page > 1) params.set('page', String(state.page))
  return `/follow-ups${query(params)}`
}

/** Export : sans événement choisi, l'événement courant AFFICHÉ (ou « none ») ; refus 409 s'il a changé (T-61). */
export function exportUrl(state: FollowUpState, format: 'xlsx' | 'csv', shownEventIds?: number[]): string {
  const params = selectionParams(state)
  params.set('format', format)
  if (state.event_ids.length === 0 && shownEventIds) params.set('current_event_id', shownEventIds.length ? String(shownEventIds[0]) : 'none')
  return `/follow-ups/export${query(params)}`
}

// ------------------------------------------------------------------ Réponses du serveur

export interface FilterPart {
  key: string
  label: string
  values: string[]
}

export interface Counters {
  passages: number
  cancelled: number
  in_progress: number
  successful: number
  abandoned: number
  followups: number
}

export interface BannerItem {
  event_id: number
  event: string
  milestone: 7 | 30 | 90
  open_count: number
}

export interface Recruiter {
  name: string | null
  job_title: string | null
  email: string | null
  phone: string | null
}

export interface FollowUpRow {
  id: number
  event: { id: number; name: string }
  started_at: string
  start_time_known?: boolean
  cancelled: boolean
  /** Annulé par l'administration, sinon par l'entreprise (T-43). */
  cancelled_by_admin?: boolean
  admin_mention?: AdminMentionValue
  learner: { id: number; first_name: string; last_name: string; filiere: string; campus: string }
  company: { id: number; name: string }
  day_choice: { value: string; label: string }
  followup: {
    requested: boolean
    /** Facultatif : une entreprise peut demander un entretien sans désigner de recruteur (décision 15). */
    recruiter: Recruiter | null
    company_contact: { name: string | null; email: string | null } | null
  }
  status: { value: StatusValue; label: string }
  opportunity_type: { id: number; label: string; active: boolean } | null
  revision: number
  status_updated_at: string | null
  comments: { count: number; last: { excerpt: string; author: string; created_at: string } | null }
}

export interface FollowUpList {
  filters: FilterPart[]
  event_ids: number[]
  counters: Counters
  banner: BannerItem[]
  data: FollowUpRow[]
  page: number
  per_page: number
  total: number
  last_page: number
  sort: Sort
  direction: 'asc' | 'desc'
}

export interface Comment {
  id: number
  author: string
  mine: boolean
  body: string
  created_at: string
  edited_at: string | null
  can_edit: boolean
}

export interface Evaluation {
  outcome: string | null
  outcome_label: string
  opportunities: string[]
  levels: { key: string; label: string; value: number | null; value_label: string | null }[]
  strengths: string[]
  improvements: string[]
  comment: string | null
}

export interface HistoryEntry {
  id: number
  from: { value: string; label: string }
  to: { value: string; label: string }
  opportunity_type: { id: number; label: string } | null
  by: string
  at: string
}

/** Détail : `comments` y est la LISTE complète (le serveur remplace le résumé de la ligne). */
export type FollowUpDetailResponse = Omit<FollowUpRow, 'comments'> & {
  evaluation: Evaluation | null
  /** Compte qui a enregistré l'évaluation (jamais le recruteur choisi : décision 9). */
  last_saved: { by: string; at: string } | null
  history: HistoryEntry[]
  comments: Comment[]
}

export interface FollowUpOptions {
  events: { id: number; label: string; date: string; current: boolean }[]
  companies: { id: number; label: string }[]
  filieres: { id: number; label: string }[]
  campuses: { id: number; label: string }[]
  opportunity_types: { id: number; label: string; active: boolean }[]
  statuses: { value: string; label: string }[]
}

// ------------------------------------------------------------------ Requêtes

/**
 * Liste du suivi, relue par l'actualisation automatique (plan T-62 v1.3, § 3.6) : ni nouvelle tentative
 * interne, ni relecture au retour du réseau, hors du contrôle commun ; annulable (signal).
 */
export function useFollowUps(state: FollowUpState) {
  const url = listUrl(state)
  // `networkMode: 'always'` : jamais mise en pause hors ligne puis relancée seule au retour du réseau (contre-revue 1, constat 5).
  return useQuery({ queryKey: [...FOLLOW_UPS_KEY, url], queryFn: async ({ signal }) => apiRequest<FollowUpList>(url, { signal }), retry: false, refetchOnReconnect: false, networkMode: 'always' })
}

export function useFollowUpOptions() {
  return useQuery({ queryKey: [...FOLLOW_UPS_KEY, 'options'], queryFn: async () => apiRequest<FollowUpOptions>('/follow-ups/options'), staleTime: 60_000 })
}

/**
 * Fiche d'un passage : JAMAIS relue d'elle-même (décision 10 du plan T-62 ; revue du code, constat 3) — ni
 * nouvelle tentative interne, ni relecture au retour du réseau. Lue à l'ouverture, après une écriture, après
 * un 409 et par « Réessayer ».
 */
export function useFollowUpDetail(id: string) {
  return useQuery({
    queryKey: [...FOLLOW_UPS_KEY, 'detail', id],
    retry: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    queryFn: async () => (await apiRequest<{ data: FollowUpDetailResponse }>(`/follow-ups/${id}`)).data,
  })
}

export function changeStatus(id: number, body: { status: StatusValue; opportunity_type_id: number | null; expected_revision: number; expected_status: StatusValue }) {
  return apiRequest<{ data: FollowUpDetailResponse }>(`/follow-ups/${id}/status`, { method: 'PATCH', body })
}

export function addComment(passage: number, body: string) {
  return apiRequest<{ data: Comment }>(`/follow-ups/${passage}/comments`, { method: 'POST', body: { body } })
}

export function updateComment(passage: number, comment: number, body: string) {
  return apiRequest<{ data: Comment }>(`/follow-ups/${passage}/comments/${comment}`, { method: 'PATCH', body: { body } })
}

export function deleteComment(passage: number, comment: number) {
  return apiRequest<void>(`/follow-ups/${passage}/comments/${comment}`, { method: 'DELETE' })
}

// ------------------------------------------------------------------ Affichage

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const SHORT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const DAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit' })

export const dateTime = (iso: string) => DATE_TIME.format(new Date(iso))
export const shortDateTime = (iso: string) => SHORT.format(new Date(iso))
export const day = (iso: string) => DAY.format(new Date(iso))
