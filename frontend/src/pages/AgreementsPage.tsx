import AgreementList from '../agreements/AgreementList'
import { formatDate, percentOf, rowsOf, useAgreements } from '../agreements/api'
import FailureMessage from '../agreements/FailureMessage'
import { primary } from '../agreements/styles'
import { tickKey, useTicks } from '../agreements/useTicks'
import { AlertGlyph, EmptyState, HandshakeGlyph } from '../companies/ui'
import { ApiError } from '../lib/api'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import UpdatedAt from '../lib/UpdatedAt'

/**
 * Conventions de partenariat (T-66, T-69 ; DECISIONS 21/12 et 30/12) : administrateur, CME et Direction.
 * Une case « Convention signée » par entreprise de l'événement ; filtre Toutes, Non signées, Signées (T-70).
 */
export default function AgreementsPage() {
  const query = useAgreements()
  useAutoRefresh({ refresh: async () => outcomeOf([await query.refetch()]), enabled: true })
  const data = query.data
  const ticks = useTicks()
  const event = data?.event
  const rows = data ? rowsOf(data) : []
  // Même état que les cases : le total et les filtres changent dès le clic.
  const signed = new Set(event ? rows.map((r) => r.company.id).filter((id, i) => ticks.pending[tickKey(event.id, id)] ?? rows[i].agreement !== null) : [])

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          {data?.event && (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <HandshakeGlyph className="h-6 w-6 shrink-0 text-indigo-600" />
              <span className="min-w-0 break-words">
                {data.event.name} · {formatDate(data.event.date)}
              </span>
            </p>
          )}
          <h1 data-agreements-title tabIndex={-1} className="mt-1 text-2xl font-bold text-slate-900 outline-none sm:text-3xl">
            Conventions de partenariat
          </h1>
          <UpdatedAt at={query.dataUpdatedAt} />
        </div>
        {data?.event && rows.length > 0 && <Progress signed={signed.size} total={rows.length} />}
      </header>

      {/* Sans liste affichée, un refus n'a pas de ligne : il reste visible ici. */}
      {!event && Object.values(ticks.failures).map((f) => <FailureMessage key={f.key} failure={f} eventId={undefined} onClose={() => ticks.dismiss(f.key)} />)}

      {query.isPending && (
        <div role="status" aria-label="Chargement…" className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
          ))}
        </div>
      )}
      {query.isError && !data && (
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Les conventions n’ont pas pu être chargées." tone="error">
          <p role="alert" className="text-sm text-red-800">
            {query.error instanceof ApiError ? query.error.message : 'Une erreur est survenue. Réessayez.'}
          </p>
          <button type="button" onClick={() => void query.refetch()} className={primary}>
            Réessayer
          </button>
        </EmptyState>
      )}
      {query.isError && data && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          <span>Actualisation impossible : vous voyez la dernière liste chargée.</span>
          <button type="button" onClick={() => void query.refetch()} className="cursor-pointer font-semibold underline underline-offset-2">
            Réessayer
          </button>
        </div>
      )}
      {data && !data.event && (
        <EmptyState icon={<HandshakeGlyph className="h-6 w-6" />} title="Aucun événement">
          <p className="text-sm text-slate-600">Les conventions se cochent une fois l’événement créé par l’administrateur.</p>
        </EmptyState>
      )}
      {data?.event && <AgreementList event={data.event} rows={rows} signed={signed} today={data.today} ticks={ticks} />}
    </section>
  )
}

function Progress({ signed, total }: { signed: number; total: number }) {
  const percent = percentOf(signed, total)
  const text = `${signed} ${signed > 1 ? 'signées' : 'signée'} sur ${total} ${total > 1 ? 'entreprises' : 'entreprise'}`
  return (
    <div className="w-full sm:w-80 lg:w-[26rem]">
      <p className="text-sm font-semibold text-slate-900">{text}</p>
      <div className="mt-1.5 flex items-center gap-3">
        <div role="progressbar" aria-label="Conventions signées" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={text} className="h-2.5 flex-1 overflow-hidden rounded-full bg-indigo-100">
          <div className="h-full rounded-full bg-indigo-600 motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${percent}%` }} />
        </div>
        <span className="text-sm tabular-nums text-slate-600">{percent} %</span>
      </div>
    </div>
  )
}
