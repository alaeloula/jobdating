import type { LearnerDay } from '../events/api'

/**
 * Recherche et filtres de la page « Entreprises » de l'apprenant (T-40, plan v1.1, § 3.2 bis). Une seule
 * normalisation pour les options, la comparaison et l'adresse ; libellés d'origine pour l'affichage.
 * Valeurs techniques : `s:` / `f:` + valeur normalisée pour un vrai libellé, `aucun` pour une valeur
 * manquante (sans collision avec un libellé réel).
 */

export type LearnerCompany = LearnerDay['companies'][number]

export const MISSING = 'aucun'
export const SECTOR_MISSING_LABEL = 'Secteur non renseigné'
export const FLOOR_MISSING_LABEL = 'Étage non renseigné'

export interface FilterOption {
  value: string
  label: string
}

/** Sans accents, minuscules, espaces des bords retirés et espaces internes réduits à un. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

function present(text: string | null): string | null {
  return text !== null && normalize(text) !== '' ? text : null
}

export function sectorValue(company: LearnerCompany): string {
  const sector = present(company.sector)
  return sector === null ? MISSING : `s:${normalize(sector)}`
}

export function floorValue(company: LearnerCompany): string {
  const floor = present(company.floor)
  return floor === null ? MISSING : `f:${normalize(floor)}`
}

/** Options déduites de la liste COMPLÈTE (avant filtrage), triées ; la valeur manquante en dernier. */
function options(companies: LearnerCompany[], value: (c: LearnerCompany) => string, label: (c: LearnerCompany) => string | null, missing: string): FilterOption[] {
  const seen = new Map<string, string>()
  let hasMissing = false
  for (const company of companies) {
    const key = value(company)
    if (key === MISSING) hasMissing = true
    else if (!seen.has(key)) seen.set(key, (label(company) ?? '').trim().replace(/\s+/g, ' '))
  }
  const list = [...seen.entries()]
    .map(([v, l]) => ({ value: v, label: l }))
    .sort((a, b) => a.value.localeCompare(b.value, 'fr', { numeric: true }))
  return hasMissing ? [...list, { value: MISSING, label: missing }] : list
}

export function sectorOptions(companies: LearnerCompany[]): FilterOption[] {
  return options(companies, sectorValue, (c) => present(c.sector), SECTOR_MISSING_LABEL)
}

export function floorOptions(companies: LearnerCompany[]): FilterOption[] {
  return options(companies, floorValue, (c) => present(c.floor), FLOOR_MISSING_LABEL)
}

/** Filtre « Rencontre » (T-40b) : `oui`, `non`, ou vide (toutes) ; toute autre valeur vaut « toutes ». */
export type MetFilter = '' | 'oui' | 'non'

export function readMetFilter(raw: string | null): MetFilter {
  return raw === 'oui' || raw === 'non' ? raw : ''
}

export interface Filters {
  q: string
  sector: string
  floor: string
  met?: MetFilter
}

/** Garde l'ordre du serveur (suggérées d'abord). */
export function applyFilters(companies: LearnerCompany[], filters: Filters): LearnerCompany[] {
  const query = normalize(filters.q)
  return companies.filter(
    (c) =>
      (query === '' || normalize(c.name).includes(query)) &&
      (filters.sector === '' || sectorValue(c) === filters.sector) &&
      (filters.floor === '' || floorValue(c) === filters.floor) &&
      (!filters.met || c.met === (filters.met === 'oui')),
  )
}
