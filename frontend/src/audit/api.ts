import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiRequest } from '../lib/api'

export interface AuditLogEntry {
  id: number
  created_at: string
  actor: { id: number | null; label: string | null } | null
  action: string
  action_label: string
  category: string
  category_label: string
  subject: { type: string; id: number | null; label: string | null } | null
  old_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  ip: string | null
}

export interface AuditLogPage {
  data: AuditLogEntry[]
  meta: { current_page: number; last_page: number; per_page: number; total: number }
}

export interface AuditFilters {
  category?: string
  user_id?: string
  from?: string
  to?: string
  page: number
}

export interface AuditFilterOptions {
  authors: { id: number; label: string }[]
  categories: { value: string; label: string }[]
}

export const PER_PAGE = 50

export function auditQueryString(filters: AuditFilters): string {
  const params = new URLSearchParams()
  if (filters.category) params.set('category', filters.category)
  if (filters.user_id) params.set('user_id', filters.user_id)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  params.set('page', String(filters.page))
  params.set('per_page', String(PER_PAGE))
  return params.toString()
}

export function useAuditLogs(filters: AuditFilters) {
  return useQuery({
    queryKey: ['audit-logs', filters],
    queryFn: () => apiRequest<AuditLogPage>(`/audit-logs?${auditQueryString(filters)}`),
    placeholderData: keepPreviousData,
  })
}

export function useAuditFilterOptions() {
  return useQuery({
    queryKey: ['audit-logs', 'filters'],
    queryFn: async () => (await apiRequest<{ data: AuditFilterOptions }>('/audit-logs/filters')).data,
    staleTime: 60_000,
  })
}

/** Export du journal d'audit (T-61) : filtres actifs, jamais la page (toutes les lignes filtrées). */
export function auditExportUrl(filters: AuditFilters, format: 'xlsx' | 'csv'): string {
  const params = new URLSearchParams(auditQueryString(filters))
  params.delete('page')
  params.delete('per_page')
  params.set('format', format)
  return `/audit-logs/export?${params.toString()}`
}

// ------------------------------------------------------------------ Journal des exports (TRA-02, T-61)

export interface ExportLogEntry {
  id: number
  created_at: string
  actor: { id: number | null; label: string }
  type: 'statistiques' | 'mes_passages' | 'journal_audit' | 'suivi_passages'
  type_label: string
  view: string | null
  format: 'xlsx' | 'csv'
  filters: { label: string; values: string[] }[]
  row_count: number
}

export interface ExportLogPage {
  data: ExportLogEntry[]
  meta: { current_page: number; last_page: number; per_page: number; total: number }
}

export interface ExportLogFilters {
  user_id?: string
  type?: string
  from?: string
  to?: string
  page: number
}

export interface ExportLogFilterOptions {
  authors: { id: number; label: string }[]
  types: { value: string; label: string }[]
}

export function exportLogQueryString(filters: ExportLogFilters): string {
  const params = new URLSearchParams()
  if (filters.user_id) params.set('user_id', filters.user_id)
  if (filters.type) params.set('type', filters.type)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  params.set('page', String(filters.page))
  params.set('per_page', String(PER_PAGE))
  return params.toString()
}

export function useExportLogs(filters: ExportLogFilters) {
  return useQuery({
    queryKey: ['export-logs', filters],
    queryFn: () => apiRequest<ExportLogPage>(`/export-logs?${exportLogQueryString(filters)}`),
    placeholderData: keepPreviousData,
  })
}

export function useExportLogFilterOptions() {
  return useQuery({
    queryKey: ['export-logs', 'filters'],
    queryFn: async () => (await apiRequest<{ data: ExportLogFilterOptions }>('/export-logs/filters')).data,
    staleTime: 60_000,
  })
}
