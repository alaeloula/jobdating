import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { keepConfirmed, type Evaluation, type EvaluationOptions, type GridValues, type SaveResponse } from '../companies/evaluationApi'
import type { PassageStatus } from '../companies/passagesApi'
import { FOLLOW_UPS_KEY } from '../followups/api'
import type { AdminMentionValue } from '../lib/AdminMention'
import { ApiError, apiRequest } from '../lib/api'

/**
 * Régularisation des passages par l'administrateur (ADM-10, T-43). Le serveur juge des droits, du jour J et des
 * inscriptions. Chaque écriture envoie l'apprenant AFFICHÉ : elle est refusée s'il a été changé entre-temps.
 */
export type Account = 'actif' | 'desactive' | 'supprime'

export interface CorrectionLearner {
  id: number
  first_name: string
  last_name: string
  filiere: string
  class: string
  campus: string
  account: Account
}

export interface CorrectionPassage {
  id: number
  status: PassageStatus
  started_at: string
  start_time_known: boolean
  ended_at: string | null
  admin_mention: AdminMentionValue
  cancelled_by_admin: boolean
  can_write: boolean
  event: { id: number; name: string; date: string; archived: boolean }
  company: { id: number; name: string }
  learner: CorrectionLearner
  /** Dernier changement d'apprenant (null : aucun) : renvoyé avec un nouveau changement. */
  learner_changed_at: string | null
  evaluation: Evaluation | null
  options: EvaluationOptions
}

export interface CorrectionOptions {
  events: { id: number; name: string; date: string; current: boolean }[]
  companies: { id: number; name: string; account: Account }[]
  learners: CorrectionLearner[]
}

export interface NewPassage {
  event_id: number
  company_id: number
  learner_id: number
  /** « HH:MM », heure du Maroc ; null : heure inconnue. */
  time: string | null
}

const URL = '/passage-corrections'
export const CORRECTIONS_KEY = ['passage-corrections'] as const
export const correctionKey = (id: number) => [...CORRECTIONS_KEY, id] as const

/** Sans événement : la liste des événements seule. */
export function useCorrectionOptions(eventId: number | null, enabled = true) {
  return useQuery({
    queryKey: [...CORRECTIONS_KEY, 'options', eventId],
    queryFn: async () => (await apiRequest<{ data: CorrectionOptions }>(`${URL}/options${eventId === null ? '' : `?event_id=${eventId}`}`)).data,
    enabled,
    retry: false,
  })
}

/** Même précaution que `usePassage` : une sauvegarde confirmée pendant la lecture n'est jamais perdue à l'écran. */
export function useCorrection(id: number) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: correctionKey(id),
    queryFn: async () => {
      const cached = () => queryClient.getQueryData<CorrectionPassage>(correctionKey(id))
      const before = cached()
      const read = (await apiRequest<{ data: CorrectionPassage }>(`${URL}/${id}`)).data
      const now = cached()
      return before && now && now !== before ? { ...read, evaluation: keepConfirmed(read.evaluation, before.evaluation, now.evaluation) } : read
    },
    retry: false,
  })
}

export async function createPassage(passage: NewPassage, attemptId: string, confirmedMeetings: number): Promise<CorrectionPassage> {
  const created = (await apiRequest<{ data?: CorrectionPassage }>(URL, { method: 'POST', body: { ...passage, attempt_id: attemptId, confirmed_meetings: confirmedMeetings } })).data
  // Réponse incomplète : issue incertaine, pas un succès.
  if (typeof created?.id !== 'number') throw new TypeError('Réponse incomplète')
  return created
}

export function saveCorrection(id: number, learnerId: number, saveId: string, changes: Partial<GridValues>): Promise<SaveResponse> {
  return apiRequest<SaveResponse>(`${URL}/${id}/evaluation`, { method: 'PATCH', body: { ...changes, save_id: saveId, shown_learner_id: learnerId } })
}

export async function finishCorrection(id: number, learnerId: number): Promise<CorrectionPassage> {
  return (await apiRequest<{ data: CorrectionPassage }>(`${URL}/${id}/finish`, { method: 'POST', body: { shown_learner_id: learnerId } })).data
}

export async function cancelCorrection(id: number, learnerId: number): Promise<CorrectionPassage> {
  return (await apiRequest<{ data: CorrectionPassage }>(`${URL}/${id}/cancel`, { method: 'POST', body: { shown_learner_id: learnerId } })).data
}

/** `shown` : le passage tel qu'il était à l'OUVERTURE de la fenêtre ; s'il a changé depuis, le serveur refuse. */
export async function changeLearner(shown: CorrectionPassage, newLearnerId: number, confirmedMeetings: number): Promise<CorrectionPassage> {
  return (await apiRequest<{ data: CorrectionPassage }>(`${URL}/${shown.id}/learner`, { method: 'PATCH', body: { shown_learner_id: shown.learner.id, shown_learner_changed_at: shown.learner_changed_at, new_learner_id: newLearnerId, confirmed_meetings: confirmedMeetings } })).data
}

/**
 * Créations dont l'issue n'est pas encore connue : contenu envoyé → identifiant. Même contenu renvoyé, même identifiant,
 * donc jamais deux passages ; une création en attente n'est pas effacée par une autre. Gardées dans l'ONGLET, par COMPTE
 * (identifiants techniques et heure, aucun nom), pour survivre à un rechargement ou à une nouvelle connexion.
 */
export type PendingCreations = Record<string, string>
const pendingKey = (userId: number) => `jobdating.regularisation.tentatives.${userId}`

export function readPending(userId: number): PendingCreations {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(pendingKey(userId)) ?? '{}')
    return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {}
  } catch {
    return {}
  }
}
/** Toujours à partir de l'état COURANT de l'onglet : un ancien formulaire ne réécrit jamais les créations d'un autre. */
function writePending(userId: number, change: (pending: PendingCreations) => void): void {
  const pending = readPending(userId)
  change(pending)
  try {
    if (Object.keys(pending).length === 0) sessionStorage.removeItem(pendingKey(userId))
    else sessionStorage.setItem(pendingKey(userId), JSON.stringify(pending))
  } catch {
    // Stockage refusé par le navigateur : la page ouverte garde quand même ses tentatives (E-33).
  }
}
export const keepPending = (userId: number, content: string, id: string) =>
  writePending(userId, (pending) => {
    pending[content] = id
  })
/** Seulement la demande réglée : la même saisie envoyée depuis avec un autre identifiant reste en attente. */
export const forgetPending = (userId: number, content: string, id: string) =>
  writePending(userId, (pending) => {
    if (pending[content] === id) delete pending[content]
  })

/**
 * L'identifiant ne doit plus servir : le serveur a lu la demande et l'a refusée, ou le passage créé a changé d'apprenant.
 * Toute autre réponse (réseau, panne, session finie, trop de demandes) ne dit rien d'un envoi précédent : il est gardé.
 */
export function isRefused(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 422 || error.code === 'passage_learner_changed')
}

/** Après toute écriture : suivi, statistiques, tableau de bord et alertes sont relus à leur prochain affichage. */
export function invalidateAfterCorrection(queryClient: QueryClient): void {
  for (const key of [FOLLOW_UPS_KEY, ['stats'], ['alerts']]) void queryClient.invalidateQueries({ queryKey: key })
}

/** Issue inconnue (réseau, serveur en panne ou occupé) : la même demande peut être renvoyée. */
export function isUncertain(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status === 0 || error.status >= 500 || error.code === 'event_busy'
}

/** Nombre de passages déjà enregistrés pour ce couple, si le serveur demande une confirmation. */
export function existingMeetings(error: unknown): number | null {
  return error instanceof ApiError && error.code === 'meeting_exists' && typeof error.payload.meetings === 'number' ? error.payload.meetings : null
}

export const civilDate = (date: string) => date.split('-').reverse().join('/')

/** Retour vers le suivi avec ses filtres ; toute autre adresse est ignorée. */
export function followUpsUrl(state: unknown): string {
  const url = (state as { followUps?: unknown } | null)?.followUps
  return typeof url === 'string' && /^\/suivi-passages(\?[^#]*)?$/.test(url) ? url : '/suivi-passages'
}
