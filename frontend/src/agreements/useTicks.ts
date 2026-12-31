import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { ApiError, currentSessionEpoch, isStaleSession } from '../lib/api'
import { AGREEMENTS_KEY, callApi, withAgreement, type Agreement, type AgreementEvent, type Agreements, type Row } from './api'

/** Enregistrement refusé ou incertain, gardé jusqu'au prochain essai, à la fermeture ou à une relecture qui le règle. */
export interface Failure {
  key: string
  eventId: number
  eventName: string
  companyId: number
  companyName: string
  /** Convention à décocher ; `null` si la case devait être cochée. */
  agreementId: number | null
  reason: string
  /** Réponse perdue : le serveur a peut-être enregistré, ou va le faire. Seule une liste qui montre le résultat tranche. */
  uncertain: boolean
  /** La liste affichée n'a pas pu être relue après l'échec. */
  outdated: boolean
}

interface State {
  /** Choix en attente d'enregistrement, par entreprise : vrai pour cocher. */
  pending: Record<string, boolean>
  failures: Record<string, Failure>
  /** Résultat annoncé aux lecteurs d'écran ; la ligne le montre déjà aux autres. */
  announcement: string
}

export const tickKey = (eventId: number, companyId: number) => `${eventId}:${companyId}`

export function failureText({ uncertain, reason, outdated }: Failure): string {
  return `${uncertain ? 'Enregistrement non confirmé.' : 'Non enregistré.'} ${reason}${outdated ? ' La liste n’a pas pu être actualisée.' : ''}`
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record }
  delete next[key]
  return next
}

/**
 * File des cases cochées et décochées (T-69), pour une session. Elle vit HORS de la page : la quitter puis y revenir
 * montre les envois en attente et bloque un second envoi pour la même entreprise (revue T-69, constat 1). Les envois
 * partent l'un après l'autre, donc une relecture n'est jamais plus ancienne que l'écriture qu'elle suit. La case
 * montre le choix fait pendant l'attente, puis l'état du serveur.
 */
function createTicks(queryClient: QueryClient, epoch: number) {
  let state: State = { pending: {}, failures: {}, announcement: '' }
  let queue = Promise.resolve()
  let unread = false
  const listeners = new Set<() => void>()
  const set = (patch: Partial<State>) => {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }

  /** Dernière lecture lancée par `reload` : abandonnée, sa réponse (un refus d'accès par exemple) ne compte plus. */
  let reading: AbortController | undefined
  const cancelReads = async () => {
    const cancelled = queryClient.cancelQueries({ queryKey: AGREEMENTS_KEY })
    reading?.abort()
    await cancelled
  }
  const store = async (eventId: number, update: (current: Agreements) => Agreements) => {
    // Une lecture partie avant l'écriture ne doit pas effacer son résultat ; une réponse tardive ne doit pas entrer
    // dans la liste d'un AUTRE événement, affiché depuis l'envoi.
    await cancelReads()
    queryClient.setQueryData<Agreements>(AGREEMENTS_KEY, (current) => (current?.event?.id === eventId ? update(current) : current))
    unread = true
  }
  /**
   * Lecture TOUJOURS partie après l'écriture, même hors de la page : celle déjà en route est abandonnée, et hors
   * connexion la lecture échoue au lieu d'attendre (contre-revue 1, constat 1). `undefined` : état réel inconnu.
   */
  const reload = async (): Promise<Agreements | undefined> => {
    unread = false
    if (epoch !== currentSessionEpoch()) return undefined // la liste est celle du compte suivant : jamais touchée
    await cancelReads()
    let fresh: Agreements | undefined
    // Pas le signal de TanStack Query : il couperait aussi cette lecture quand on quitte la page.
    const queryFn = async () => {
      reading = new AbortController()
      return (fresh = await callApi<Agreements>(queryClient, '/conventions', { signal: reading.signal }, epoch))
    }
    await queryClient.fetchQuery({ queryKey: AGREEMENTS_KEY, queryFn, retry: false, networkMode: 'always' }).catch(() => undefined)
    return fresh
  }

  /** L'état voulu est-il celui du serveur ? */
  const reached = (f: Failure, data: Agreements) => (f.agreementId === null ? data.data.some((a) => a.company.id === f.companyId) : !data.data.some((a) => a.id === f.agreementId))
  let announced: Failure | undefined
  /** Dit l'état final : une convention décochée peut avoir été recochée par quelqu'un d'autre. */
  const announce = (attempt: Failure, data?: Agreements) => {
    announced = attempt
    set({ announcement: resultOf(attempt, data) })
  }
  const resultOf = ({ agreementId, companyId, companyName, eventId }: Failure, data?: Agreements) => {
    const again = agreementId !== null && data?.event?.id === eventId ? data.data.find((a) => a.company.id === companyId) : undefined
    const result = again ? `recochée par ${again.created_by}` : agreementId === null ? 'enregistrée' : 'décochée'
    return `Convention de ${companyName} ${result}.`
  }

  // Toute relecture réussie règle les échecs du même événement (constat 4). `manual` : écriture locale, pas une lecture.
  const stop = queryClient.getQueryCache().subscribe((change) => {
    if (change.type !== 'updated' || change.action.type !== 'success' || change.action.manual || change.query.queryKey[0] !== AGREEMENTS_KEY[0]) return
    const data = change.action.data as Agreements
    for (const failure of Object.values(state.failures)) {
      if (failure.eventId !== data.event?.id) continue
      if (reached(failure, data)) {
        set({ failures: without(state.failures, failure.key) })
        announce(failure, data)
      } else if (failure.outdated) {
        set({ failures: { ...state.failures, [failure.key]: { ...failure, outdated: false } } })
      }
    }
  })

  const send = async (event: AgreementEvent, { company, agreement }: Row) => {
    const attempt: Failure = {
      key: tickKey(event.id, company.id), eventId: event.id, eventName: event.name, companyId: company.id, companyName: company.name,
      agreementId: agreement?.id ?? null, reason: '', uncertain: false, outdated: false,
    }
    const removed = (current: Agreements) => ({ ...current, data: current.data.filter((a) => a.id !== agreement?.id) })
    try {
      if (agreement) {
        await callApi(queryClient, `/conventions/${agreement.id}`, { method: 'DELETE' }, epoch)
        await store(event.id, removed)
      } else {
        const saved = await callApi<{ data: Agreement }>(queryClient, '/conventions', { method: 'POST', body: { event_id: event.id, company_id: company.id } }, epoch)
        await store(event.id, (current) => withAgreement(current, saved.data))
      }
      announce(attempt)
    } catch (error) {
      if (isStaleSession(error)) return
      const failure = error instanceof ApiError ? error : new ApiError(0, 'Une erreur est survenue. Réessayez.')
      // 404 : déjà décochée par quelqu'un d'autre, le résultat voulu est atteint.
      const gone = agreement !== null && failure.status === 404
      if (gone) await store(event.id, removed)
      const fresh = await reload()
      // Réponse perdue ou autre personne plus rapide : l'état relu est peut-être déjà celui demandé.
      const known = fresh?.event?.id === event.id
      if (gone || (known && reached(attempt, fresh))) {
        announce(attempt, fresh)
        return
      }
      const reason = failure.code === 'event_not_current' ? 'L’événement courant a changé.' : (Object.values(failure.errors)[0]?.[0] ?? failure.message)
      // Liste relue sans le résultat : le serveur travaille peut-être encore (contre-revue 2, constat 1).
      const uncertain = failure.status === 0 || failure.status >= 500
      set({ failures: { ...state.failures, [attempt.key]: { ...attempt, reason, uncertain, outdated: !fresh } } })
    }
  }

  return {
    epoch,
    stop,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    read: () => state,
    dismiss: (key: string) => set({ failures: without(state.failures, key) }),
    /** Inverse l'état affiché de la ligne : coche une entreprise sans convention, décoche sinon. */
    toggle: (event: AgreementEvent, row: Row) => {
      const key = tickKey(event.id, row.company.id)
      if (key in state.pending) return
      set({ pending: { ...state.pending, [key]: row.agreement === null }, failures: without(state.failures, key) })
      queue = queue
        .then(() => send(event, row))
        .finally(() => {
          set({ pending: without(state.pending, key) })
          if (Object.keys(state.pending).length > 0 || !unread) return
          // Recochée entre la suppression et cette lecture : l'annonce est corrigée (contre-revue 1, constat 3).
          void reload().then((fresh) => {
            if (fresh && announced) set({ announcement: resultOf(announced, fresh) })
          })
        })
    },
  }
}

const stores = new WeakMap<QueryClient, ReturnType<typeof createTicks>>()

/** File de la session actuelle : après un changement de compte, l'ancienne n'est plus affichée et n'envoie plus rien. */
function ticksOf(queryClient: QueryClient) {
  const known = stores.get(queryClient)
  const epoch = currentSessionEpoch()
  if (known?.epoch === epoch) return known
  known?.stop()
  const created = createTicks(queryClient, epoch)
  stores.set(queryClient, created)
  return created
}

export function useTicks() {
  const ticks = ticksOf(useQueryClient())
  return { ...useSyncExternalStore(ticks.subscribe, ticks.read), toggle: ticks.toggle, dismiss: ticks.dismiss }
}
