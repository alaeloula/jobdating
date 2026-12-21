import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'

/** Conventions de partenariat (T-66 ; DECISIONS 16/12 et 21/12) : le serveur applique toutes les règles. */
export const AGREEMENTS_KEY = ['agreements'] as const
export const REMARK_MAX = 500
/** Même borne que le serveur : « 26 » saisi pour l'année donne 0026 dans un champ de date. */
export const DATE_MIN = '2000-01-01'

export interface Agreement {
  id: number
  company: { id: number; name: string; has_logo: boolean }
  signed_on: string
  remark: string | null
  revision: number
  created_by: string
  created_at: string
  corrected_by: string | null
  corrected_at: string | null
}

export interface Agreements {
  event: { id: number; name: string; date: string; editable: boolean } | null
  /** Jour du serveur, à l'heure du Maroc. */
  today: string
  default_date: string
  companies: { id: number; name: string }[]
  data: Agreement[]
}

export function useAgreements() {
  // Relectures : seulement `useAutoRefresh` et après une écriture (jamais pendant une saisie).
  return useQuery({ queryKey: AGREEMENTS_KEY, queryFn: () => apiRequest<Agreements>('/conventions'), retry: false, refetchOnReconnect: false })
}

/**
 * Résultat d'une écriture dans la liste, dans l'ordre du serveur (signature la plus récente, puis dernière saisie).
 * Réponse tardive : une version plus récente, ou une suppression, déjà relue n'est jamais remplacée.
 */
export function withAgreement(current: Agreements, agreement: Agreement): Agreements {
  const known = current.data.find((a) => a.id === agreement.id)
  if (known ? known.revision > agreement.revision : agreement.revision > 1) return current
  const data = [...current.data.filter((a) => a.id !== agreement.id), agreement]
  data.sort((a, b) => b.signed_on.localeCompare(a.signed_on) || b.id - a.id)
  return { ...current, data }
}

/** Entreprises comptées : participantes, plus celles retirées depuis qui gardent leur convention. */
export function progress(data: Agreements): { signed: number; total: number; percent: number } {
  const total = new Set([...data.companies.map((c) => c.id), ...data.data.map((a) => a.company.id)]).size
  const signed = data.data.length
  // 100 % seulement quand toutes ont signé.
  const percent = total === 0 ? 0 : signed === total ? 100 : Math.min(99, Math.round((signed / total) * 100))
  return { signed, total, percent }
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function matchesName(name: string, search: string): boolean {
  return plain(name).includes(plain(search.trim()))
}

/** « 2026-12-25 » → « 25/12/2026 ». */
export function formatDate(date: string): string {
  return date.split('-').reverse().join('/')
}

const dayOf = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' })
const timeOf = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' })

/** « à 11:20 » aujourd'hui, sinon « le 25/12/2026 à 11:20 ». */
export function formatMoment(iso: string, today: string): string {
  const at = new Date(iso)
  const day = dayOf.format(at)
  return `${day === today ? '' : `le ${formatDate(day)} `}à ${timeOf.format(at)}`
}
