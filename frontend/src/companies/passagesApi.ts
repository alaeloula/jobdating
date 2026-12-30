import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import type { AdminMentionValue } from '../lib/AdminMention'
import { keepConfirmed, type Evaluation } from './evaluationApi'
import { eventLearnerKey, type EventLearnerSheet } from './learnersApi'
import { moroccoFormat } from '../lib/moroccoTime'

/**
 * Passages de l'entreprise connectée (ENT-04, plan T-30 v1.3, § 3). Le serveur reste juge : périmètre,
 * jour J, doubles soumissions. Aucun champ d'évaluation ici (T-31).
 */
export type PassageStatus = 'a_evaluer' | 'evalue' | 'annule'

export interface Passage {
  id: number
  status: PassageStatus
  started_at: string
  /** Faux : passage ajouté par l'administration sans heure (T-43) ; passer par `lib/passageTime`. */
  start_time_known?: boolean
  /** « Créé / Modifié par l'administration » (T-43). */
  admin_mention?: AdminMentionValue
  ended_at: string | null
  /** Rang parmi les rencontres non annulées (« Passage n° k ») ; null pour un passage annulé. */
  number: number | null
  /** Écritures possibles : événement courant, le jour J. */
  can_write: boolean
  learner: EventLearnerSheet
  /** Évaluation de MON entreprise (T-31) ; null si rien n'a encore été saisi. */
  evaluation: Evaluation | null
}

/** Démarrage : une tentative = un identifiant + ses paramètres, gardés ensemble jusqu'à une issue définitive. */
export interface StartAttempt {
  attemptId: string
  learnerId: number
  newMeeting: boolean
}

export function newAttempt(learnerId: number, newMeeting: boolean): StartAttempt {
  return { attemptId: crypto.randomUUID(), learnerId, newMeeting }
}

export async function startPassage(attempt: StartAttempt): Promise<Passage> {
  const body: Record<string, unknown> = { learner_id: attempt.learnerId, attempt_id: attempt.attemptId }
  if (attempt.newMeeting) body.new_meeting = true
  return (await apiRequest<{ data: Passage }>('/me/passages', { method: 'POST', body })).data
}

/** `learnerId` : apprenant AFFICHÉ ; le serveur refuse si l'administration l'a changé entre-temps (T-43). */
export async function finishPassage(id: number, learnerId: number): Promise<Passage> {
  return (await apiRequest<{ data: Passage }>(`/me/passages/${id}/finish`, { method: 'POST', body: { shown_learner_id: learnerId } })).data
}

export async function cancelPassage(id: number, learnerId: number): Promise<Passage> {
  return (await apiRequest<{ data: Passage }>(`/me/passages/${id}/cancel`, { method: 'POST', body: { shown_learner_id: learnerId } })).data
}

export const passageKey = (id: number) => ['passage', id] as const

/**
 * Sauvegarde confirmée PENDANT la lecture : la réponse peut dater d'avant elle. Les rubriques confirmées sont
 * gardées ; sinon une réouverture montrerait une décision vide si la lecture suivante échoue (contre-revue 2 de
 * T-67, constat 1).
 */
export function usePassage(id: number) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: passageKey(id),
    queryFn: async () => {
      const cached = () => queryClient.getQueryData<Passage>(passageKey(id))
      const before = cached()
      const read = (await apiRequest<{ data: Passage }>(`/me/passages/${id}`)).data
      const now = cached()
      return before && now && now !== before ? { ...read, evaluation: keepConfirmed(read.evaluation, before.evaluation, now.evaluation) } : read
    },
    retry: false,
  })
}

/** Après une écriture réussie (même si l'écran a été quitté) : listes, fiche, résumé et passage relus. */
export function invalidateAfterPassage(queryClient: QueryClient, learnerId: number, passage?: Passage): void {
  if (passage) queryClient.setQueryData(passageKey(passage.id), passage)
  void queryClient.invalidateQueries({ queryKey: ['event-learners'] })
  void queryClient.invalidateQueries({ queryKey: eventLearnerKey(learnerId) })
  invalidatePassageLists(queryClient)
}

/** « Mes passages » et résumé du tableau de bord (T-33) : relus après toute écriture d'un passage. */
export function invalidatePassageLists(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['my-passages'] })
  void queryClient.invalidateQueries({ queryKey: ['my-passages-summary'] })
}

const TIME = moroccoFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** Heure locale du Maroc (HH:MM). */
export function hhmm(iso: string): string {
  return TIME.format(new Date(iso))
}

/**
 * Adresse à retrouver au retour (recherche, filtres, page), portée par l'état de navigation. Chemins
 * acceptés EXACTEMENT (plan T-33 v1.2, § 3.2) : accueil, « Apprenants » et « Mes passages », requête comprise.
 */
export function listUrlFrom(state: unknown): string {
  const url = (state as { listUrl?: unknown } | null)?.listUrl
  return typeof url === 'string' && /^\/entreprise(\/apprenants|\/passages)?(\?[^#]*)?$/.test(url) ? url : '/entreprise/apprenants'
}
