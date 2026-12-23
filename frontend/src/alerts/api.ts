import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import type { Account } from '../stats/statsApi'

/** Alertes (NOTIF-02, STAT-06, T-42 ; DECISIONS 23/12) : le serveur calcule les listes et applique les droits. */
export const ALERT_LISTS = ['sans_passage', 'peu_de_passages', 'faiblement_evalues', 'souvent_non_adequats', 'entreprises_a_relancer', 'entreprises_peu_actives'] as const
export type AlertList = (typeof ALERT_LISTS)[number]
/** `sous_seuil` : liste ouverte par une notification dont le seuil n'est celui d'aucune des six alertes. */
export type ShownList = AlertList | 'sous_seuil'

export const ALERTS_NOTIFY = 'alerts.notify'
export const ALERTS_SETTINGS = 'alerts.settings'

export interface SettingsPayload {
  enabled: boolean
  every_hours: number
  start_hour: number
  end_hour: number
  notify_below: number
  few_passages_below: number
  low_level: number
  rejected_rate: number
  to_evaluate_from: number
  company_passages_below: number
}

export interface AlertSettings extends SettingsPayload {
  min_leveled: number
  min_decisions: number
  hours: number[]
}

export interface AlertBoard {
  event: { id: number; name: string; date: string } | null
  phase: 'none' | 'before' | 'day' | 'after'
  settings: AlertSettings
  counts: { lists: Record<ShownList, number>; learners: number; companies: number } | null
  last_check: { at: string; outcome: 'sent' | 'nobody' | 'not_started' | 'no_recipient'; learners: number } | null
  next_check_at: string | null
}

export interface LearnerAlert {
  id: number
  first_name: string
  last_name: string
  campus: string
  filiere: string
  passages: number
  average: number | null
  decisions: number
  rejected: number
  account: Account
}

export interface CompanyAlert {
  id: number
  name: string
  floor: string | null
  table: string | null
  passages: number
  to_evaluate: number
}

interface Listed extends AlertBoard {
  campuses: { id: number; label: string }[]
  filieres: { id: number; label: string }[]
}
export type AlertPage =
  | (Listed & { list: Exclude<ShownList, CompanyList>; rows: LearnerAlert[] })
  | (Listed & { list: CompanyList; rows: CompanyAlert[] })

type CompanyList = 'entreprises_a_relancer' | 'entreprises_peu_actives'
export type WritableList = 'sans_passage' | 'peu_de_passages'

export const aboutCompanies = (list: ShownList): list is CompanyList => list === 'entreprises_a_relancer' || list === 'entreprises_peu_actives'
/** Jamais pour une liste liée aux évaluations : le message révélerait un avis. */
export const isWritable = (list: ShownList): list is WritableList => list === 'sans_passage' || list === 'peu_de_passages'

export const ALERT_LABEL: Record<AlertList, string> = {
  sans_passage: 'Sans aucun passage',
  peu_de_passages: 'Peu de passages',
  faiblement_evalues: 'Faiblement évalués',
  souvent_non_adequats: 'Souvent « Non adéquat »',
  entreprises_a_relancer: 'Entreprises à relancer',
  entreprises_peu_actives: 'Entreprises peu actives',
}

const level = (n: number) => String(n).replace('.', ',')
const passages = (n: number) => `${n} ${n > 1 ? 'passages' : 'passage'}`

export function labelOf(list: ShownList, s: AlertSettings): string {
  return list === 'sous_seuil' ? `Moins de ${passages(s.notify_below)}` : ALERT_LABEL[list]
}

/** Règle courte, sous le nombre du tableau de bord. */
export function hintOf(list: AlertList, d: AlertBoard): string {
  const s = d.settings
  switch (list) {
    case 'sans_passage':
      return `sur ${d.counts?.learners ?? 0} apprenants`
    case 'peu_de_passages':
      return `moins de ${s.few_passages_below}`
    case 'faiblement_evalues':
      return `niveau moyen sous ${level(s.low_level)} sur 4`
    case 'souvent_non_adequats':
      return `${s.rejected_rate} % des décisions ou plus`
    case 'entreprises_a_relancer':
      return `${passages(s.to_evaluate_from)} «\u00a0À\u00a0évaluer\u00a0» ou plus`
    case 'entreprises_peu_actives':
      return `moins de ${passages(s.company_passages_below)}`
  }
}

/** Règle complète, au-dessus de la liste. */
export function ruleOf(list: ShownList, s: AlertSettings): string {
  switch (list) {
    case 'sans_passage':
      return 'Apprenants inscrits qui n’ont encore rencontré aucune entreprise.'
    case 'peu_de_passages':
      return `Apprenants inscrits avec moins de ${passages(s.few_passages_below)}, ceux sans aucun passage compris.`
    case 'sous_seuil':
      return `Apprenants inscrits avec moins de ${passages(s.notify_below)} : seuil de la notification.`
    case 'faiblement_evalues':
      return `Apprenants dont le niveau moyen est sous ${level(s.low_level)} sur 4, avec au moins ${s.min_leveled} évaluations où un niveau est rempli.`
    case 'souvent_non_adequats':
      return `Apprenants jugés « Non adéquat » dans ${s.rejected_rate} % des décisions ou plus, avec au moins ${s.min_decisions} décisions.`
    case 'entreprises_a_relancer':
      return `Entreprises avec ${passages(s.to_evaluate_from)} « À évaluer » ou plus.`
    case 'entreprises_peu_actives':
      return `Entreprises avec moins de ${passages(s.company_passages_below)}.`
  }
}

export interface AlertState {
  list: ShownList
  campuses: string[]
  filieres: string[]
}

const isList = (value: string | null): value is ShownList => value === 'sous_seuil' || (ALERT_LISTS as readonly string[]).includes(value ?? '')
const ids = (value: string | null) => [...new Set((value ?? '').split(',').filter((v) => /^[1-9]\d{0,8}$/.test(v)))].slice(0, 20)

/** Événement d'une alerte reçue (T-42) : la page ne montre que l'événement courant et signale l'écart. */
export function eventFrom(params: URLSearchParams): number | null {
  return Number(ids(params.get('evenement'))[0] ?? 0) || null
}

/** État lu dans l'adresse ; une valeur inconnue est ignorée. */
export function stateFrom(params: URLSearchParams): AlertState {
  const list = params.get('liste')
  return { list: isList(list) ? list : 'sans_passage', campuses: ids(params.get('campus')), filieres: ids(params.get('filieres')) }
}

export function addressFrom(state: AlertState): string {
  const params = new URLSearchParams({ liste: state.list })
  if (state.campuses.length) params.set('campus', state.campuses.join(','))
  if (state.filieres.length) params.set('filieres', state.filieres.join(','))
  return `?${params.toString().replaceAll('%2C', ',')}`
}

export function alertsUrl(state: AlertState | null): string {
  if (!state) return '/alerts'
  const params = new URLSearchParams({ list: state.list })
  // Les entreprises n'ont ni campus ni filière : filtres gardés dans l'adresse, mais pas envoyés.
  if (!aboutCompanies(state.list)) {
    state.campuses.forEach((id) => params.append('campus_ids[]', id))
    state.filieres.forEach((id) => params.append('filiere_ids[]', id))
  }
  return `/alerts?${params.toString()}`
}

export const ALERTS_KEY = ['alerts'] as const

/** Lecture relue par `useAutoRefresh` seulement, comme « Statistiques » : ni nouvelle tentative, ni retour du réseau. */
export function useAlerts<T extends AlertBoard>(state: AlertState | null) {
  const url = alertsUrl(state)
  return useQuery({
    queryKey: [...ALERTS_KEY, url],
    queryFn: ({ signal }) => apiRequest<T>(url, { signal }),
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  })
}

export interface NotifyPreview {
  learners: number
  recipients: number
  /** Événement et seuil qui ont produit ces nombres : rendus à l'envoi, refusé s'ils ont changé. */
  event_id: number
  below: number
}
export const previewNotify = () => apiRequest<NotifyPreview>('/alerts/notify-preview')

/** Envoi confirmé à l'écran. Même `id` : le serveur rend le message existant, sans second envoi. */
export interface Attempt {
  id: string
  event_id: number
  below: number
}

/** Nombre de personnes prévenues ; `null` si la réponse ne le confirme pas : l'envoi doit alors rester gardé. */
export async function notifyTeam({ id, event_id, below }: Attempt): Promise<number | null> {
  const answer = await apiRequest<{ data?: { recipients_count?: unknown } | null } | null>('/alerts/notify', { method: 'POST', body: { attempt_id: id, event_id, below } })
  const count = answer?.data?.recipients_count
  return isId(count) ? Number(count) : null
}

const attemptKey = (userId: number) => `jobdating.alerte-en-attente.${userId}`

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const isId = (value: unknown) => Number.isInteger(value) && Number(value) >= 1

/** Envoi sans réponse, gardé dans l'onglet pour CE compte : il survit au rechargement de la page. Valeur abîmée : ignorée. */
export function readAttempt(userId: number): Attempt | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(attemptKey(userId)) ?? 'null') as Attempt | null
    return value && typeof value.id === 'string' && UUID.test(value.id) && isId(value.event_id) && isId(value.below) ? { id: value.id, event_id: value.event_id, below: value.below } : null
  } catch {
    return null
  }
}

/** Faux si le navigateur n'a pas gardé l'envoi : un rechargement pourrait alors l'envoyer deux fois. */
export function keepAttempt(userId: number, attempt: Attempt): boolean {
  try {
    sessionStorage.setItem(attemptKey(userId), JSON.stringify(attempt))
  } catch {
    return false
  }
  if (readAttempt(userId)?.id === attempt.id) return true
  // Écrit mais illisible : rien ne sera envoyé, donc rien à reprendre après un rechargement.
  forgetAttempt(userId)
  return false
}

export function forgetAttempt(userId: number) {
  try {
    sessionStorage.removeItem(attemptKey(userId))
  } catch {
    // Au pire, la page proposera de reprendre un envoi déjà fait : le serveur le reconnaît.
  }
}

/** Valeurs telles que saisies : le serveur vérifie tout et répond champ par champ. */
export const saveSettings = (values: Record<keyof SettingsPayload, string | boolean>) =>
  apiRequest<{ data: AlertSettings }>('/alerts/settings', { method: 'PUT', body: values })
