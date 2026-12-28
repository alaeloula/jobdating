import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'

/** Apprenant vu par l'entreprise (ENT-02, PC-15) : jamais de CNIE ni de téléphone. */
export interface EventLearner {
  id: number
  first_name: string
  last_name: string
  email: string | null
  filiere: { id: number; label: string }
  campus: { id: number; label: string }
  school_class: { id: number; label: string }
  promotion: { id: number; label: string }
  has_cv: boolean
  /** Rencontres non annulées de MON entreprise avec cet apprenant (T-30, « Rencontré × n »). */
  meetings: number
}

export type EventLearnersResponse =
  | {
      state: 'open'
      event: { id: number; name: string; date: string; location: string }
      placement: { floor: string | null; table_label: string | null }
      data: EventLearner[]
      meta: { current_page: number; last_page: number; total: number }
    }
  | { state: 'not_participating'; event: null; placement: null; data: []; meta: null }

export interface EventLearnerFilters {
  search: string
  filiere_id: string
  campus_id: string
  class_id: string
  promotion_id: string
  cv: '' | 'with'
}

export const EMPTY_EVENT_LEARNER_FILTERS: EventLearnerFilters = { search: '', filiere_id: '', campus_id: '', class_id: '', promotion_id: '', cv: '' }

export function eventLearnersQuery(filters: EventLearnerFilters, page: number): string {
  const params = new URLSearchParams()
  const search = filters.search.trim()
  if (search) params.set('search', search)
  for (const key of ['filiere_id', 'campus_id', 'class_id', 'promotion_id', 'cv'] as const) {
    if (filters[key]) params.set(key, filters[key])
  }
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `?${query}` : ''
}

/**
 * Liste des inscrits de l'événement courant (plan T-23 v1.1, § 3). Clé par filtres et page : la
 * réponse d'une ancienne saisie ne remplace jamais la plus récente. Les lignes précédentes restent
 * affichées pendant un rechargement ; la page vérifie qu'elles viennent du même événement.
 */
export function useEventLearners(filters: EventLearnerFilters, page: number) {
  const query = eventLearnersQuery(filters, page)
  return useQuery({
    queryKey: ['event-learners', query],
    queryFn: () => apiRequest<EventLearnersResponse>(`/me/event-learners${query}`),
    placeholderData: keepPreviousData,
  })
}

/** Valeur stabilisée après `delay` ms sans changement (recherche pendant la frappe). */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** Initiales (pas de photo, décision 5) : première lettre du prénom et du nom. */
export function initials(first: string, last: string): string {
  return `${first.trim().charAt(0)}${last.trim().charAt(0)}`.toLocaleUpperCase('fr-FR')
}

/** Couleurs des initiales (texte blanc, contraste AA), choisies d'après l'identifiant. */
const AVATAR_COLORS = ['bg-indigo-700', 'bg-teal-700', 'bg-purple-700', 'bg-amber-800', 'bg-rose-700', 'bg-blue-700', 'bg-emerald-800']

export function avatarColor(id: number): string {
  return AVATAR_COLORS[id % AVATAR_COLORS.length]
}

// ---- Fiche d'un apprenant (T-24, ENT-03) ----

/** Fiche vue par l'entreprise : champs de la liste (sans `has_cv`), compétences actives, état du CV. */
export interface EventLearnerSheet extends Omit<EventLearner, 'has_cv'> {
  competences: { id: number; label: string }[]
  cv: { version: string; added_at: string; source: 'televerse' | 'plateforme_cme' } | null
  /** Dernière rencontre non annulée de mon entreprise (T-30) ; absente dans la projection d'un passage. */
  last_meeting?: { id: number; started_at: string; start_time_known?: boolean; status: 'a_evaluer' | 'evalue' } | null
  /** Démarrage possible : événement courant, le jour J (T-30). */
  can_start?: boolean
}

export const eventLearnerKey = (id: number) => ['event-learner', id] as const

export function useEventLearner(id: number) {
  return useQuery({
    queryKey: eventLearnerKey(id),
    queryFn: async () => (await apiRequest<{ data: EventLearnerSheet }>(`/me/event-learners/${id}`)).data,
    retry: false,
  })
}
