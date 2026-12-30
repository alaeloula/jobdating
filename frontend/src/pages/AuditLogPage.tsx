import { useQueryClient } from '@tanstack/react-query'
import { Fragment, useState } from 'react'
import {
  auditExportUrl,
  useAuditFilterOptions,
  useAuditLogs,
  useExportLogFilterOptions,
  useExportLogs,
  type AuditFilters,
  type AuditLogEntry,
  type ExportLogFilters,
} from '../audit/api'
import { useMe } from '../auth/queries'
import ExportMenu from '../exports/ExportMenu'
import { ApiError } from '../lib/api'
import { moroccoFormat } from '../lib/moroccoTime'

const dateFormat = moroccoFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Résumé d'une ligne : élément concerné et changements principaux. */
function summary(entry: AuditLogEntry): string {
  const parts: string[] = []
  if (entry.subject?.label) parts.push(entry.subject.label)
  const keys = Object.keys({ ...(entry.old_values ?? {}), ...(entry.new_values ?? {}) })
  for (const key of keys.slice(0, 2)) {
    const before = entry.old_values?.[key]
    const after = entry.new_values?.[key]
    parts.push(entry.old_values && key in entry.old_values ? `${key} : ${formatValue(before)} → ${formatValue(after)}` : `${key} : ${formatValue(after)}`)
  }
  return parts.join(' · ') || '—'
}

function Detail({ entry }: { entry: AuditLogEntry }) {
  const keys = Object.keys({ ...(entry.old_values ?? {}), ...(entry.new_values ?? {}) })
  return (
    <div className="space-y-2 text-sm">
      <p className="text-slate-600">
        {entry.subject ? `Élément : ${entry.subject.label ?? entry.subject.type} (${entry.subject.type} #${entry.subject.id ?? '—'})` : 'Aucun élément lié'}
        {entry.ip ? ` · Adresse IP : ${entry.ip}` : ''}
      </p>
      {keys.length > 0 ? (
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 pr-4 font-semibold">Champ</th>
              <th className="py-1 pr-4 font-semibold">Avant</th>
              <th className="py-1 font-semibold">Après</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key} className="border-t border-slate-200">
                <td className="py-1 pr-4 font-medium">{key}</td>
                <td className="py-1 pr-4 break-all">{formatValue(entry.old_values?.[key])}</td>
                <td className="py-1 break-all">{formatValue(entry.new_values?.[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-slate-600">Aucune valeur enregistrée.</p>
      )}
    </div>
  )
}

/**
 * Journal d'audit (TRA-01), réservé à l'administrateur : d'après la maquette admin-13. Onglet « Exports »
 * (TRA-02, plan T-61 v1.4, décision 5) : journal des exports réalisés.
 */
export default function AuditLogPage() {
  const [tab, setTab] = useState<'journal' | 'exports'>('journal')
  const tabs = [
    { value: 'journal', label: 'Journal' },
    { value: 'exports', label: 'Exports' },
  ] as const

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Journal d’audit</h1>
        <p className="mt-1 text-sm text-slate-600">
          Non modifiable. Conservé 1 an, puis purgé automatiquement. Consultation réservée à l’administration.
        </p>
      </div>

      <div role="tablist" aria-label="Journaux" className="flex gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`-mb-px min-h-11 cursor-pointer border-b-2 px-4 text-sm font-semibold transition ${
              tab === t.value ? 'border-indigo-600 text-indigo-800' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'journal' ? <JournalView /> : <ExportsView />}
    </section>
  )
}

function JournalView() {
  const [filters, setFilters] = useState<AuditFilters>({ page: 1 })
  const canExport = useMe().data?.permissions.includes('exports.create') ?? false
  const [openId, setOpenId] = useState<number | null>(null)
  const options = useAuditFilterOptions()
  const logs = useAuditLogs(filters)
  // Liste affichée pas encore à jour des filtres (nouveau filtre en cours de chargement ou en échec) : ni les
  // anciennes lignes ni l'export ne sont proposés (revue du code T-61, constat 2).
  const rows = logs.isPlaceholderData || logs.isError ? undefined : logs.data
  // Export seulement quand la liste affichée est celle du filtre actif ET à jour : pas pendant un rechargement,
  // notamment celui qui suit un export (son action « Export préparé » change le journal : contre-revue, constat 2).
  const outdated = rows === undefined || logs.isFetching
  const queryClient = useQueryClient()
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
    void queryClient.invalidateQueries({ queryKey: ['export-logs'] })
  }

  const update = (patch: Partial<AuditFilters>) => {
    setOpenId(null)
    setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }))
  }

  const chip = (active: boolean) =>
    `min-h-10 rounded-full border px-4 text-sm font-semibold ${
      active ? 'border-indigo-700 bg-indigo-50 text-indigo-800' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
    }`

  const error = logs.error instanceof ApiError ? logs.error.message : logs.error ? 'Le journal ne peut pas être chargé.' : null
  // Pagination du filtre actif seulement (contre-revue, constat 3).
  const meta = rows?.meta

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Catégories" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!filters.category} className={chip(!filters.category)} onClick={() => update({ category: undefined })}>
          Toutes les actions
        </button>
        {options.data?.categories.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-pressed={filters.category === c.value}
            className={chip(filters.category === c.value)}
            onClick={() => update({ category: c.value })}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Auteur
          <select
            value={filters.user_id ?? ''}
            onChange={(e) => update({ user_id: e.target.value || undefined })}
            className="h-10 min-w-56 rounded-lg border border-slate-300 bg-white px-3 font-normal"
          >
            <option value="">Tous les auteurs</option>
            {options.data?.authors.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Du
          <input
            type="date"
            value={filters.from ?? ''}
            onChange={(e) => update({ from: e.target.value || undefined })}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Au
          <input
            type="date"
            value={filters.to ?? ''}
            onChange={(e) => update({ to: e.target.value || undefined })}
            className="h-10 rounded-lg border border-slate-300 bg-white px-3 font-normal"
          />
        </label>
        {canExport && (
          <div className="ml-auto">
            <ExportMenu
              options={[
                { key: 'csv', label: 'CSV (.csv)', hint: 'Toutes les lignes filtrées', format: 'csv', path: auditExportUrl(filters, 'csv') },
                { key: 'xlsx', label: 'Excel (.xlsx)', hint: 'Toutes les lignes filtrées', format: 'xlsx', path: auditExportUrl(filters, 'xlsx') },
              ]}
              unavailable={outdated ? (logs.isError ? 'Liste non chargée : réessayez.' : 'Mise à jour de la liste…') : undefined}
              // Après CHAQUE tentative (un fichier refusé a pu être tracé) : journal relu (2e contre-revue, constat 1).
              onSettled={reload}
            />
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-800">
          <span>{error}</span>
          {/* Relance sur place, filtres et page inchangés (2e contre-revue du code T-61, constat 3). */}
          <button type="button" onClick={() => void logs.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Date</th>
              <th scope="col" className="px-4 py-3 font-semibold">Auteur</th>
              <th scope="col" className="px-4 py-3 font-semibold">Action</th>
              <th scope="col" className="px-4 py-3 font-semibold">Détail</th>
            </tr>
          </thead>
          <tbody>
            {(logs.isPending || logs.isPlaceholderData) && (
              <tr>
                <td colSpan={4} role="status" className="px-4 py-6 text-center text-slate-500">Chargement…</td>
              </tr>
            )}
            {rows?.data.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">Aucune action pour ces filtres.</td>
              </tr>
            )}
            {rows?.data.map((entry) => {
              const open = openId === entry.id
              return (
                <Fragment key={entry.id}>
                  <tr className="border-t border-slate-100">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{dateFormat.format(new Date(entry.created_at))}</td>
                    <td className="px-4 py-3 font-semibold">{entry.actor?.label ?? 'Visiteur non connecté'}</td>
                    <td className="px-4 py-3">{entry.action_label}</td>
                    <td className="px-4 py-3 text-slate-700">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenId(open ? null : entry.id)}
                        className="text-left hover:underline"
                      >
                        {summary(entry)}
                      </button>
                    </td>
                  </tr>
                  {open && (
                    <tr className="bg-slate-50">
                      <td colSpan={4} className="px-4 py-3">
                        <Detail entry={entry} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>

      {meta && meta.last_page > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={meta.current_page <= 1}
            onClick={() => update({ page: meta.current_page - 1 })}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 font-semibold disabled:opacity-50"
          >
            Précédent
          </button>
          <span className="text-slate-600">
            Page {meta.current_page} / {meta.last_page} · {meta.total} actions
          </span>
          <button
            type="button"
            disabled={meta.current_page >= meta.last_page}
            onClick={() => update({ page: meta.current_page + 1 })}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 font-semibold disabled:opacity-50"
          >
            Suivant
          </button>
        </nav>
      )}
    </div>
  )
}

const VIEW_LABELS: Record<string, string> = {
  'statistiques:complet': 'Classeur complet',
  'statistiques:passages': 'Détail des passages',
  'statistiques:companies': 'Par entreprise',
  'statistiques:learners': 'Par apprenant',
  'mes_passages:passages': 'Liste des passages',
  'mes_passages:learners': 'Par apprenant',
}

/** Journal des exports (TRA-02) : qui a exporté quoi, quand, avec quels filtres ; aucune donnée exportée. */
function ExportsView() {
  const [filters, setFilters] = useState<ExportLogFilters>({ page: 1 })
  const options = useExportLogFilterOptions()
  const logs = useExportLogs(filters)
  // Lignes et pagination du filtre actif seulement (contre-revue, constat 3).
  const current = logs.isPlaceholderData || logs.isError ? undefined : logs.data
  const update = (patch: Partial<ExportLogFilters>) => setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }))
  const error = logs.error instanceof ApiError ? logs.error.message : logs.error ? 'Le journal des exports ne peut pas être chargé.' : null
  const meta = current?.meta
  const field = 'h-10 rounded-lg border border-slate-300 bg-white px-3 font-normal'

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Une ligne par fichier préparé pour téléchargement : auteur, type, format, filtres appliqués et nombre de lignes. Le contenu exporté n’est jamais conservé.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Auteur
          <select value={filters.user_id ?? ''} onChange={(e) => update({ user_id: e.target.value || undefined })} className={`${field} min-w-56`}>
            <option value="">Tous les auteurs</option>
            {options.data?.authors.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Type
          <select value={filters.type ?? ''} onChange={(e) => update({ type: e.target.value || undefined })} className={`${field} min-w-44`}>
            <option value="">Tous les types</option>
            {options.data?.types.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Du
          <input type="date" value={filters.from ?? ''} onChange={(e) => update({ from: e.target.value || undefined })} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-slate-700">
          Au
          <input type="date" value={filters.to ?? ''} onChange={(e) => update({ to: e.target.value || undefined })} className={field} />
        </label>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-800">
          <span>{error}</span>
          {/* Relance sur place, filtres et page inchangés (2e contre-revue du code T-61, constat 3). */}
          <button type="button" onClick={() => void logs.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Date</th>
              <th scope="col" className="px-4 py-3 font-semibold">Auteur</th>
              <th scope="col" className="px-4 py-3 font-semibold">Export</th>
              <th scope="col" className="px-4 py-3 font-semibold">Filtres</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Lignes</th>
            </tr>
          </thead>
          <tbody>
            {(logs.isPending || logs.isPlaceholderData) && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">Chargement…</td>
              </tr>
            )}
            {current?.data.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">Aucun export pour ces filtres.</td>
              </tr>
            )}
            {current?.data.map((entry) => (
              <tr key={entry.id} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3 whitespace-nowrap text-slate-600">{dateFormat.format(new Date(entry.created_at))}</td>
                <td className="px-4 py-3 font-semibold">{entry.actor.label}</td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap items-center gap-2">
                    {entry.type_label}
                    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase ring-1 ${entry.format === 'xlsx' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-sky-50 text-sky-700 ring-sky-200'}`}>
                      {entry.format}
                    </span>
                  </span>
                  {entry.view && VIEW_LABELS[`${entry.type}:${entry.view}`] && (
                    <span className="mt-0.5 block text-xs text-slate-500">{VIEW_LABELS[`${entry.type}:${entry.view}`]}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-700">
                  {entry.filters.length === 0 ? 'Aucun filtre' : entry.filters.map((f) => `${f.label} : ${f.values.join(', ')}`).join(' · ')}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{entry.row_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta && meta.last_page > 1 && (
        <nav aria-label="Pagination des exports" className="flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={meta.current_page <= 1}
            onClick={() => update({ page: meta.current_page - 1 })}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 font-semibold disabled:opacity-50"
          >
            Précédent
          </button>
          <span className="text-slate-600">
            Page {meta.current_page} / {meta.last_page} · {meta.total} exports
          </span>
          <button
            type="button"
            disabled={meta.current_page >= meta.last_page}
            onClick={() => update({ page: meta.current_page + 1 })}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 font-semibold disabled:opacity-50"
          >
            Suivant
          </button>
        </nav>
      )}
    </div>
  )
}
