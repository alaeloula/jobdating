import { Link } from 'react-router'
import { AlertGlyph, ArrowRightGlyph, CheckGlyph } from '../companies/ui'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import { addressFrom, ALERT_LABEL, ALERT_LISTS, hintOf, useAlerts, type AlertBoard, type AlertList } from './api'
import { AlertListIcon } from './icons'

/**
 * Bloc « À surveiller » du tableau de bord (STAT-06, T-42) : six nombres de l'événement courant, relus toutes les
 * 60 s sans recharger la page. Lecture séparée : un échec ne cache jamais les statistiques.
 */
export default function WatchBlock() {
  const query = useAlerts<AlertBoard>(null)
  useAutoRefresh({ refresh: async () => outcomeOf([await query.refetch()]), enabled: true })
  const d = query.data
  if (d?.phase === 'none') return null
  return (
    <section aria-labelledby="a-surveiller" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="a-surveiller" className="font-semibold text-slate-900">À surveiller</h2>
        {d?.counts && (
          <Link to="/alertes" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-indigo-700 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-indigo-600">
            Toutes les alertes
            <ArrowRightGlyph className="h-4 w-4" />
          </Link>
        )}
      </div>
      {query.isError && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="flex items-start gap-2">
            <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{d ? 'Actualisation impossible : vous voyez les dernières alertes chargées.' : 'Les alertes n’ont pas pu être chargées.'}</span>
          </span>
          <button type="button" onClick={() => void query.refetch()} className="min-h-11 cursor-pointer font-semibold underline underline-offset-2">Réessayer</button>
        </div>
      )}
      {!d && !query.isError && (
        <div role="status" aria-label="Chargement des alertes…" className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          {ALERT_LISTS.map((list) => (
            <div key={list} className="h-32 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
          ))}
        </div>
      )}
      {d?.phase === 'before' && <p className="mt-1 text-sm text-slate-600">Les alertes commencent le jour de l’événement.</p>}
      {d?.counts && (
        <ul className="mt-3 grid grid-cols-2 gap-3 motion-safe:animate-fade-in lg:grid-cols-3 xl:grid-cols-6">
          {ALERT_LISTS.map((list) => (
            <li key={list}>
              <Tile list={list} count={d.counts?.lists[list] ?? 0} hint={hintOf(list, d)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Tile({ list, count, hint }: { list: AlertList; count: number; hint: string }) {
  const tone =
    count === 0
      ? 'bg-emerald-50/60 text-emerald-800 ring-emerald-200'
      : list === 'sans_passage'
        ? 'bg-red-50 text-red-800 ring-red-200'
        : 'bg-amber-50 text-amber-900 ring-amber-200'
  return (
    <Link
      to={`/alertes${addressFrom({ list, campuses: [], filieres: [] })}`}
      className={`flex h-full flex-col rounded-2xl p-3.5 ring-1 transition duration-200 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 motion-safe:hover:-translate-y-0.5 ${tone}`}
    >
      <span className="flex items-center justify-between">
        <span className="text-3xl font-bold tabular-nums">{count}</span>
        {count === 0 ? <CheckGlyph className="h-5 w-5" /> : <AlertListIcon list={list} />}
      </span>
      <span className="mt-1 text-sm font-semibold text-slate-900">{ALERT_LABEL[list]}</span>
      <span className="mt-0.5 text-xs text-slate-600">{hint}</span>
    </Link>
  )
}
