import { useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import { moroccoFormat } from '../lib/moroccoTime'

/**
 * « Mes passages » de l'apprenant (APP-02, T-40b) : regroupés par événement, le plus récent d'abord. Liste
 * blanche du serveur : aucune donnée d'évaluation (RG-EVA-04, PC-12) ; l'écran n'affiche que ces champs.
 */
export interface LearnerPassage {
  id: number
  /** ISO 8601 avec décalage, converti dans le fuseau du Maroc à l'affichage. */
  started_at: string
  start_time_known?: boolean
  /** Rang de la rencontre avec la même entreprise, tous événements (« 2e passage »). */
  rank: number
  company: { id: number; name: string; has_logo: boolean }
}

export interface LearnerPassageGroup {
  /** `date` : date civile AAAA-MM-JJ, affichée telle quelle. */
  event: { id: number; name: string; date: string }
  passages: LearnerPassage[]
}

export const LEARNER_PASSAGES_KEY = ['learner', 'passages'] as const

export function useLearnerPassages() {
  return useQuery({
    queryKey: LEARNER_PASSAGES_KEY,
    queryFn: async ({ signal }) => (await apiRequest<{ data: LearnerPassageGroup[] }>('/me/learner-passages', { signal })).data,
  })
}

const dateTime = moroccoFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** « 15/12/2026 à 10:42 », heure du Maroc quel que soit le fuseau du navigateur. */
export function meetingTime(iso: string): string {
  const parts = Object.fromEntries(dateTime.formatToParts(new Date(iso)).map((p) => [p.type, p.value]))
  return `${parts.day}/${parts.month}/${parts.year} à ${parts.hour}:${parts.minute}`
}

/** Date civile AAAA-MM-JJ → JJ/MM/AAAA, sans conversion de fuseau. */
export function civilDate(date: string): string {
  return date.split('-').reverse().join('/')
}

/** « 2e passage », « 3e passage »… */
export function rankLabel(rank: number): string {
  return `${rank}e passage`
}
