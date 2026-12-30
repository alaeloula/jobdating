import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'
import type { CvState } from '../learners/api'
import { moroccoFormat } from '../lib/moroccoTime'

export const CV_UPLOAD = 'cv.upload'
export const CV_HISTORY = 'cv.history'
export const CV_VIEW = 'cv.view'

export type CvResult = 'created' | 'replaced' | 'unchanged'

export interface CvHistoryEntry {
  id: number
  action: 'televerse' | 'remplace' | 'retire' | 'importe' | 'inchange' | 'echec'
  source: CvState['source']
  author: string | null
  size: number | null
  reason: string | null
  created_at: string
}

interface HistoryPage {
  data: CvHistoryEntry[]
  meta: { current_page: number; last_page: number; total: number }
}

/** Téléversement (CV-01). Le contenu du fichier ne passe jamais par le cache TanStack. */
export async function uploadCv(learnerId: number, file: File): Promise<{ data: CvState; status: CvResult }> {
  const form = new FormData()
  form.append('file', file)
  return apiRequest(`/learners/${learnerId}/cv`, { method: 'POST', body: form })
}

/** Retrait (DECISIONS 26/11). */
export async function removeCv(learnerId: number): Promise<void> {
  await apiRequest(`/learners/${learnerId}/cv`, { method: 'DELETE' })
}

export const cvHistoryKey = (learnerId: number) => ['cv-history', learnerId] as const

/** Historique des ajouts (CV-04), du plus récent au plus ancien. */
export function useCvHistory(learnerId: number, page: number) {
  return useQuery({
    queryKey: [...cvHistoryKey(learnerId), page],
    queryFn: () => apiRequest<HistoryPage>(`/learners/${learnerId}/cv/history?page=${page}`),
  })
}

const DATE = moroccoFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso))
}

/** Libellé de l'état du CV (maquette cme-01). */
export function cvLabel(cv: CvState | null | undefined): string {
  if (!cv) return 'Aucun CV'
  return cv.source === 'plateforme_cme' ? `Plateforme CME · ${formatDate(cv.added_at)}` : `Téléversé le ${formatDate(cv.added_at)}`
}

export const HISTORY_LABEL: Record<CvHistoryEntry['action'], string> = {
  televerse: 'Téléversé',
  remplace: 'Remplacé',
  retire: 'Retiré',
  importe: 'Importé (plateforme CME)',
  inchange: 'Inchangé (plateforme CME)',
  echec: 'Échec de l’import',
}

// ---- Import depuis la plateforme CME (CV-02, T-22) ----

export type ImportStatus = 'en_attente' | 'en_cours' | 'termine' | 'echec'

export interface CvImportSummary {
  id: number
  status: ImportStatus
  error: string | null
  total: number
  counts: { imported: number; unchanged: number; failed: number; not_processed: number }
  author: string | null
  created_at: string
  finished_at: string | null
}

export interface LatestImport {
  data: CvImportSummary | null
  enabled: boolean
}

export interface ImportFailure {
  learner_id: number
  name: string
  reason: string | null
}

interface ImportReport {
  data: CvImportSummary
  enabled: boolean
  failures: ImportFailure[]
  meta: { current_page: number; last_page: number; total: number }
}

/** Identifiants cochés OU filtres figés (mêmes filtres que la liste). Le serveur recompte toujours. */
export type ImportSelection = { ids: number[] } | { filters: Record<string, string | number> }

export type ImportOneResult = CvResult | 'missing' | 'invalid'

/** Import immédiat d'un apprenant. */
export async function importCv(learnerId: number): Promise<{ status: ImportOneResult; data: CvState | null }> {
  return apiRequest(`/learners/${learnerId}/cv/import`, { method: 'POST' })
}

/** Comptage serveur de la demande (confirmation). */
export async function countImport(selection: ImportSelection): Promise<number> {
  const res = await apiRequest<{ data: { count: number } }>('/cv-imports/count', { method: 'POST', body: selection })
  return res.data.count
}

/** Création idempotente : la même `request_key` renvoie le même import si la réponse s'est perdue. */
export async function createImport(selection: ImportSelection, requestKey: string): Promise<CvImportSummary> {
  const res = await apiRequest<{ data: CvImportSummary }>('/cv-imports', { method: 'POST', body: { ...selection, request_key: requestKey } })
  return res.data
}

export const LATEST_IMPORT_KEY = ['cv-imports', 'latest'] as const

export const isImportActive = (i: CvImportSummary | null | undefined) => i?.status === 'en_attente' || i?.status === 'en_cours'

/**
 * Dernier import (bandeau) : relu toutes les 3 s tant qu'il est en attente ou en cours. Une réponse
 * tardive qui décrit un import PLUS ANCIEN que celui déjà connu est ignorée.
 */
export function useLatestImport(enabled = true) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: LATEST_IMPORT_KEY,
    enabled,
    queryFn: async () => {
      const res = await apiRequest<LatestImport>('/cv-imports/latest')
      const known = queryClient.getQueryData<LatestImport>(LATEST_IMPORT_KEY)?.data
      if (known && (!res.data || res.data.id < known.id)) return { ...res, data: known }
      return res
    },
    refetchInterval: (query) => (isImportActive(query.state.data?.data) ? 3000 : false),
  })
}

/** Rapport : échecs paginés (nom, motif), relus quand le nombre d'échecs change. */
export function useImportReport(id: number, failed: number, page: number) {
  return useQuery({
    queryKey: ['cv-imports', id, 'report', failed, page],
    queryFn: () => apiRequest<ImportReport>(`/cv-imports/${id}?page=${page}`),
  })
}
