import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { formatMoment } from '../agreements/api'
import type { RoleName } from '../auth/types'
import { apiRequest } from '../lib/api'
import { moroccoFormat } from '../lib/moroccoTime'

/** Notifications internes (NOTIF-01, T-41 ; DECISIONS 16/12 et 22/12) : le serveur applique toutes les règles. */
export const TITLE_MAX = 120
export const BODY_MAX = 1000

export type NotificationType = 'annonce' | 'rappel' | 'alerte'

export interface ReceivedNotification {
  id: number
  type: NotificationType
  title: string
  body: string
  sender: string
  sent_at: string
  read: boolean
  /** Page ouverte par le bouton du message (T-42), choisie par le serveur. */
  link: 'alerts' | 'follow_ups' | null
  event_id: number | null
}

export interface ReceivedPage {
  data: ReceivedNotification[]
  next_before: number | null
}

export interface SentMessage {
  id: number
  type: NotificationType
  title: string
  body: string
  sender: string
  target: 'role' | 'all' | 'event_participants' | 'event_learners' | 'staff' | 'alert_learners'
  target_role: RoleName | null
  /** Liste d'alerte visée (T-42). */
  target_list?: string | null
  recipients_count: number
  sent_at: string
}

export interface SentPage {
  data: SentMessage[]
  next_before: number | null
}

export interface TargetEvent {
  id: number
  name: string
}

export interface TargetPayload {
  target: SentMessage['target']
  target_role?: RoleName
  event_id?: number
  list?: 'sans_passage' | 'peu_de_passages'
  campus_ids?: number[]
  filiere_ids?: number[]
}

export interface MessagePayload extends TargetPayload {
  type: NotificationType
  title: string
  body: string
}

/** Message confirmé par l'utilisateur, avec SON événement et le nombre de destinataires annoncé. */
export interface Confirmed {
  message: MessagePayload
  event: TargetEvent | null
  count: number
  /** Destinataires choisis par la page « Alertes ». */
  label?: string
}

/** Message en cours de saisie. */
export interface Draft {
  type: NotificationType
  /** Valeur de la liste : cible, ou « role:cme ». */
  target: string
  /** Événement affiché au moment du choix de la cible : jamais remplacé par un autre sans nouveau choix. */
  event: TargetEvent | null
  title: string
  body: string
  /** Même numéro tant que l'issue d'un envoi est inconnue : le serveur n'enregistre qu'un message. */
  attemptId: string
  /** Envoi dont la réponse n'est jamais arrivée : repris tel quel, même après fermeture de la fenêtre. */
  unresolved: Confirmed | null
}

export const newDraft = (): Draft => ({ type: 'annonce', target: '', event: null, unresolved: null, title: '', body: '', attemptId: crypto.randomUUID() })

const UNREAD_KEY = ['notifications', 'unread'] as const
const RECEIVED_KEY = ['notifications', 'received'] as const
const SENT_KEY = ['notifications', 'sent'] as const

const reads = { retry: false, refetchOnReconnect: false } as const
const after = (before: number | null) => (before === null ? '' : `?before=${before}`)

/** Compteur de la cloche : relu par `useAutoRefresh` dans la mise en page, une seule fois pour tout l'écran. */
export function useUnreadCount(enabled: boolean) {
  return useQuery({ queryKey: UNREAD_KEY, queryFn: ({ signal }) => apiRequest<{ unread: number }>('/notifications/unread-count', { signal }), enabled, ...reads })
}

export function useReceived() {
  const client = useQueryClient()
  return useInfiniteQuery({
    queryKey: RECEIVED_KEY,
    queryFn: async ({ pageParam, signal }) => {
      const page = await apiRequest<ReceivedPage>(`/notifications${after(pageParam)}`, { signal })
      // La cloche a sa propre lecture, relancée APRÈS la liste : une liste lente n'écrit jamais un ancien nombre.
      if (pageParam === null) void client.invalidateQueries({ queryKey: UNREAD_KEY })
      return page
    },
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.next_before,
    ...reads,
  })
}

export function useSent(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: SENT_KEY,
    queryFn: ({ pageParam, signal }) => apiRequest<SentPage>(`/notifications/sent${after(pageParam)}`, { signal }),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.next_before,
    enabled,
    ...reads,
  })
}

/**
 * Lecture d'une notification (`id`) ou de toutes celles affichées (`upTo`). Les relectures en vol sont annulées :
 * une réponse partie avant l'écriture ne remet jamais l'ancien nombre.
 */
export function useMarkRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (what: { id: number } | { upTo: number }) =>
      'id' in what
        ? apiRequest<void>(`/notifications/${what.id}/read`, { method: 'PATCH' })
        : apiRequest<void>('/notifications/read-all', { method: 'POST', body: { up_to: what.upTo } }),
    onSuccess: async (_, what) => {
      await Promise.all([client.cancelQueries({ queryKey: UNREAD_KEY }), client.cancelQueries({ queryKey: RECEIVED_KEY })])
      const concerned = (n: ReceivedNotification) => ('id' in what ? n.id === what.id : n.id <= what.upTo)
      client.setQueryData<InfiniteData<ReceivedPage, number | null>>(RECEIVED_KEY, (current) =>
        current && { ...current, pages: current.pages.map((page) => ({ ...page, data: page.data.map((n) => (concerned(n) ? { ...n, read: true } : n)) })) },
      )
      void client.invalidateQueries({ queryKey: UNREAD_KEY })
    },
  })
}

export function useTargetOptions(enabled: boolean) {
  return useQuery({
    queryKey: ['notifications', 'options'],
    queryFn: ({ signal }) => apiRequest<{ event: TargetEvent | null }>('/notifications/options', { signal }),
    enabled,
    ...reads,
    refetchOnMount: 'always',
  })
}

export function countRecipients(target: TargetPayload): Promise<{ count: number }> {
  const query = new URLSearchParams(Object.entries(target).flatMap(([key, value]) => (Array.isArray(value) ? value.map((v) => [`${key}[]`, String(v)]) : [[key, String(value)]])))
  return apiRequest<{ count: number }>(`/notifications/recipients-count?${query.toString()}`)
}

export function sendMessage(attemptId: string, message: MessagePayload): Promise<{ data: { id: number; recipients_count: number } }> {
  return apiRequest('/notifications', { method: 'POST', body: { attempt_id: attemptId, ...message } })
}

export const TYPE_LABEL: Record<NotificationType, string> = { annonce: 'Annonce', rappel: 'Rappel', alerte: 'Alerte' }

export const ROLE_TARGETS: [RoleName, string][] = [
  ['apprenant', 'Apprenants (tous les comptes)'],
  ['entreprise', 'Entreprises (tous les comptes)'],
  ['cme', 'Équipe CME'],
  ['direction', 'Direction'],
  ['administrateur', 'Administrateurs'],
]

export function targetLabel(target: SentMessage['target'], role: RoleName | null | undefined, list?: string | null): string {
  if (target === 'all') return 'Tous les utilisateurs'
  if (target === 'event_participants') return 'Participants de l’événement'
  if (target === 'event_learners') return 'Apprenants inscrits à l’événement'
  if (target === 'staff') return 'Administrateur et équipe CME'
  if (target === 'alert_learners') return list === 'sans_passage' ? 'Apprenants sans aucun passage' : 'Apprenants avec peu de passages'
  return ROLE_TARGETS.find(([name]) => name === role)?.[1] ?? 'Un rôle'
}

/** Rend le focus après la disparition ou la désactivation du bouton utilisé ; jamais si l'utilisateur est ailleurs. */
export function restoreFocus(used: Element | null, target: HTMLElement | null | undefined) {
  const active = document.activeElement
  if (active === null || active === document.body || active === used) target?.focus()
}

export const people = (count: number) => `${count} ${count > 1 ? 'personnes' : 'personne'}`

const dayOf = moroccoFormat('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })

/** « à 11:20 » aujourd'hui, sinon « le 25/12/2026 à 11:20 » (heure du Maroc). */
export const sentAt = (iso: string) => formatMoment(iso, dayOf.format(new Date()))
