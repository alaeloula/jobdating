import { useQuery, type QueryClient } from '@tanstack/react-query'
import { ApiError, apiRequest, currentSessionEpoch, notifyForbidden, notifyUnauthorized, type ApiRequestOptions } from '../lib/api'
import { moroccoFormat } from '../lib/moroccoTime'

/** Conventions de partenariat : une case par entreprise (T-66, T-69 ; DECISIONS 21/12 et 30/12). */
export const AGREEMENTS_KEY = ['agreements'] as const

export interface AgreementCompany {
  id: number
  name: string
  has_logo: boolean
}

export interface Agreement {
  id: number
  company: AgreementCompany
  created_by: string
  created_at: string
}

export interface AgreementEvent {
  id: number
  name: string
  date: string
  editable: boolean
}

export interface Agreements {
  event: AgreementEvent | null
  /** Jour du serveur, à l'heure du Maroc. */
  today: string
  companies: AgreementCompany[]
  data: Agreement[]
}

export interface Row {
  company: AgreementCompany
  agreement: Agreement | null
  /** Retirée de l'événement depuis : garde sa convention. */
  withdrawn: boolean
}

/**
 * Appel d'API de cet écran, qui peut répondre après qu'on l'a quitté : un refus d'accès (403) ne ramène à l'accueil
 * que si l'écran est encore affiché (contre-revue 1, constat 2)
 * et si l'appel n'a pas été abandonné (contre-revue 2, constat 2). La fin de session (401) agit partout.
 */
export async function callApi<T>(client: QueryClient, path: string, options: ApiRequestOptions = {}, epoch = currentSessionEpoch()): Promise<T> {
  try {
    return await apiRequest<T>(path, { ...options, silent: true }, false, epoch)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) notifyUnauthorized(epoch)
    if (error instanceof ApiError && error.status === 403 && !options.signal?.aborted && client.getQueryCache().find({ queryKey: AGREEMENTS_KEY })?.isActive()) notifyForbidden(epoch)
    throw error
  }
}

export function useAgreements() {
  // Relectures : seulement `useAutoRefresh` et après une écriture.
  return useQuery({ queryKey: AGREEMENTS_KEY, queryFn: ({ client, signal }) => callApi<Agreements>(client, '/conventions', { signal }), retry: false, refetchOnReconnect: false })
}

/** Une ligne par entreprise participante, plus celles retirées depuis qui gardent leur convention ; ordre alphabétique. */
export function rowsOf(data: Agreements): Row[] {
  const signed = new Map(data.data.map((a) => [a.company.id, a]))
  const present = new Set(data.companies.map((c) => c.id))
  const rows = [
    ...data.companies.map((company) => ({ company, agreement: signed.get(company.id) ?? null, withdrawn: false })),
    ...data.data.filter((a) => !present.has(a.company.id)).map((agreement) => ({ company: agreement.company, agreement, withdrawn: true })),
  ]
  return rows.sort((a, b) => a.company.name.localeCompare(b.company.name, 'fr') || a.company.id - b.company.id)
}

/** Case cochée. Réponse tardive : une convention plus récente de la même entreprise n'est jamais remplacée. */
export function withAgreement(current: Agreements, agreement: Agreement): Agreements {
  const known = current.data.find((a) => a.company.id === agreement.company.id)
  if (known && known.id >= agreement.id) return current
  return { ...current, data: [...current.data.filter((a) => a !== known), agreement] }
}

/** Listes de l'écran (T-70 ; DECISIONS 31/12). */
export type AgreementFilter = 'all' | 'unsigned' | 'signed'

export function matchesFilter(signed: boolean, filter: AgreementFilter): boolean {
  return filter === 'all' || signed === (filter === 'signed')
}

/** Avancement en % ; 100 seulement quand toutes ont signé. */
export function percentOf(signed: number, total: number): number {
  return total === 0 ? 0 : signed === total ? 100 : Math.min(99, Math.round((signed / total) * 100))
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function matchesName(name: string, search: string): boolean {
  return plain(name).includes(plain(search.trim()))
}

/** « 2026-12-25 » → « 25/12/2026 ». */
export function formatDate(date: string): string {
  return date.split('-').reverse().join('/')
}

const dayOf = moroccoFormat('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' })
const timeOf = moroccoFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** « à 11:20 » aujourd'hui, sinon « le 25/12/2026 à 11:20 ». */
export function formatMoment(iso: string, today: string): string {
  const at = new Date(iso)
  const day = dayOf.format(at)
  return `${day === today ? '' : `le ${formatDate(day)} `}à ${timeOf.format(at)}`
}
