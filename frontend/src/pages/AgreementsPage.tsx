import { useState } from 'react'
import Workspace, { type Notice } from '../agreements/Workspace'
import { formatDate, progress, useAgreements, type Agreements } from '../agreements/api'
import { primary } from '../agreements/styles'
import { AlertGlyph, CheckGlyph, EmptyState, HandshakeGlyph } from '../companies/ui'
import { ApiError } from '../lib/api'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import UpdatedAt from '../lib/UpdatedAt'

/**
 * Conventions de partenariat (T-66 ; DECISIONS 16/12 et 21/12) : administrateur, CME et Direction. Liste et
 * formulaire côte à côte sur ordinateur ; formulaire par-dessus la liste sur téléphone.
 */
export default function AgreementsPage() {
  const query = useAgreements()
  useAutoRefresh({ refresh: async () => outcomeOf([await query.refetch()]), enabled: true })
  const data = query.data
  // Au niveau de la page : le message reste quand l'événement affiché change.
  const [notice, setNotice] = useState<Notice | null>(null)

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
        {data?.event && <Progress data={data} />}
      </header>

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
          <p className="text-sm text-slate-600">Les conventions s’ajoutent une fois l’événement créé par l’administrateur.</p>
        </EmptyState>
      )}
      {notice && (
        <p role={notice.tone === 'ok' ? 'status' : 'alert'} className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm ring-1 motion-safe:animate-pop-in ${notice.tone === 'ok' ? 'bg-emerald-50 text-emerald-900 ring-emerald-200' : 'bg-red-50 text-red-800 ring-red-200'}`}>
          {notice.tone === 'ok' ? <CheckGlyph className="h-4 w-4 shrink-0" /> : <AlertGlyph className="h-4 w-4 shrink-0" />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {notice.event && notice.event.id !== data?.event?.id && `${notice.event.name} : `}
            {notice.text}
          </span>
        </p>
      )}
      {data?.event && <Workspace data={data} event={data.event} setNotice={setNotice} />}
    </section>
  )
}

function Progress({ data }: { data: Agreements }) {
  const { signed, total, percent } = progress(data)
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
