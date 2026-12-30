const button = 'min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'

/**
 * Historique des imports en erreur, ou page suivante jamais lue (T-49, E-06) : il n'y a alors pas de pagination sous
 * la liste, « Précédent » reste donc ici, y compris pendant un nouvel essai lent (revue, constat 6).
 */
export default function HistoryStatus({
  history,
  page,
  onPrevious,
}: {
  history: { data: unknown; isError: boolean; isFetching: boolean; refetch: () => unknown }
  page: number
  onPrevious: () => void
}) {
  const unread = history.data === undefined && page > 1
  if (!history.isError && !unread) return null
  return (
    <div className={`mt-2 flex flex-wrap items-center gap-2 ${history.isError ? 'text-red-800' : 'text-slate-600'}`}>
      {history.isError ? <p role="alert">L’historique n’a pas pu être chargé.</p> : <p role="status">Chargement de l’historique…</p>}
      {unread && (
        <button type="button" className={button} onClick={onPrevious}>
          Précédent
        </button>
      )}
      {history.isError && (
        <button type="button" className={button} disabled={history.isFetching} onClick={() => void history.refetch()}>
          Réessayer
        </button>
      )}
    </div>
  )
}
