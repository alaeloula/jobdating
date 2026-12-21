import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { formatDate, isImportActive, useImportReport, type CvImportSummary } from './api'

const button = 'min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'

function summary(i: CvImportSummary): string {
  const { imported, unchanged, failed, not_processed: left } = i.counts
  const done = imported + unchanged + failed
  switch (i.status) {
    case 'en_attente':
      return `Import en attente : ${i.total} apprenant(s) à traiter.`
    case 'en_cours':
      return `Import en cours : ${done} / ${i.total} traité(s) (${imported} importé(s), ${unchanged} inchangé(s), ${failed} échec(s)).`
    case 'termine':
      return `Dernier import terminé le ${formatDate(i.finished_at ?? i.created_at)} : ${imported} importé(s), ${unchanged} inchangé(s), ${failed} échec(s).`
    case 'echec':
      return `Import interrompu : ${imported} importé(s), ${left} non traité(s).`
  }
}

/**
 * Bandeau « Dernier import » (plan T-22 v1.2, § 3). La liste et le compteur « Sans CV » sont relus
 * quand l'import passe à un état final (terminé ou interrompu). Rapport : échecs paginés.
 */
export default function CvImportBanner({ current, onHide }: { current: CvImportSummary; onHide: () => void }) {
  const queryClient = useQueryClient()
  const [report, setReport] = useState(false)
  const seen = useRef<{ id: number; active: boolean } | null>(null)
  const active = isImportActive(current)

  useEffect(() => {
    const before = seen.current
    seen.current = { id: current.id, active }
    if (before && before.id === current.id && before.active && !active) {
      void queryClient.invalidateQueries({ queryKey: ['learners'] })
    }
  }, [current.id, active, queryClient])

  return (
    <section aria-label="Dernier import de groupe" className={`space-y-2 rounded-2xl border p-4 ${current.status === 'echec' ? 'border-red-200 bg-red-50' : 'border-teal-200 bg-teal-50'}`}>
      <p className="text-sm text-slate-600">
        Dernier import de groupe · {formatDate(current.created_at)}
        {current.author ? ` · ${current.author}` : ''}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="font-semibold">
          {summary(current)}
        </p>
        <div className="flex flex-wrap gap-2">
          {current.counts.failed > 0 && (
            <button type="button" className={button} aria-expanded={report} onClick={() => setReport(!report)}>
              {report ? 'Masquer le rapport' : `Voir les échecs (${current.counts.failed})`}
            </button>
          )}
          {!active && (
            <button type="button" className={button} aria-label="Masquer le bandeau du dernier import" onClick={onHide}>
              Masquer
            </button>
          )}
        </div>
      </div>
      {current.status === 'echec' && current.error && <p className="text-sm text-red-800">Motif : {current.error}</p>}
      {report && current.counts.failed > 0 && <ImportReport key={current.id} current={current} />}
    </section>
  )
}

function ImportReport({ current }: { current: CvImportSummary }) {
  const [page, setPage] = useState(1)
  const report = useImportReport(current.id, current.counts.failed, page)
  const meta = report.data?.meta

  if (report.isLoading) return <p className="text-sm text-slate-600">Chargement du rapport…</p>
  if (report.isError) {
    return (
      <div>
        <p role="alert" className="text-sm text-red-800">
          {report.error instanceof ApiError ? report.error.message : 'Le rapport n’a pas pu être chargé.'}
        </p>
        <button type="button" className={`${button} mt-2`} onClick={() => void report.refetch()}>
          Réessayer
        </button>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      <table className="w-full rounded-lg bg-white text-left text-sm">
        <caption className="sr-only">Apprenants en échec</caption>
        <thead className="text-slate-600">
          <tr>
            <th className="px-3 py-2">Apprenant</th>
            <th className="px-3 py-2">Motif</th>
          </tr>
        </thead>
        <tbody>
          {(report.data?.failures ?? []).map((f) => (
            <tr key={f.learner_id} className="border-t border-slate-100">
              <td className="px-3 py-2">{f.name || `Apprenant n° ${f.learner_id}`}</td>
              <td className="px-3 py-2">{f.reason ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {meta && meta.last_page > 1 && (
        <nav aria-label="Pages du rapport" className="flex items-center gap-2">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          <span className="text-sm">
            Page {meta.current_page} sur {meta.last_page}
          </span>
          <button type="button" className={button} disabled={page >= meta.last_page} onClick={() => setPage(page + 1)}>
            Suivant
          </button>
        </nav>
      )}
    </div>
  )
}
