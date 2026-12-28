import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { Counters, StatusPill } from '../pages/CompanyPassagesPage'
import { startTime } from '../lib/passageTime'
import { usePassagesSummary } from './myPassagesApi'
import { hhmm } from './passagesApi'
import { AlertGlyph, ArrowRightGlyph, SearchGlyph, SkeletonRows } from './ui'

const HOME = '/entreprise'

/**
 * Tableau de bord de la journée (ENT-01 ; maquettes entreprise-01, entreprise-09, entreprise-ordi-01 ; plan
 * T-33 v1.2, § 3.3) : recherche, passages à évaluer, compteurs, derniers passages, fin de l'événement.
 * `eventId` : événement affiché par l'accueil. Un résumé d'un AUTRE événement (courant changé entre les deux
 * réponses, décision 12) n'est jamais montré ; un résumé inconnu ne vaut jamais zéro.
 */
export default function CompanyDay({ eventId }: { eventId: number }) {
  const summary = usePassagesSummary()
  const data = summary.data
  const consistent = data?.state === 'open' && data.event?.id === eventId
  // Contextes différents : UNE relecture par couple d'événements (pas de boucle si le serveur persiste).
  const retried = useRef<string | null>(null)
  const mismatch = summary.isSuccess && !consistent ? `${data?.event?.id ?? 'aucun'}:${eventId}` : null
  useEffect(() => {
    if (mismatch && retried.current !== mismatch) {
      retried.current = mismatch
      void summary.refetch()
    }
  }, [mismatch, summary])

  return (
    <div className="space-y-5">
      <Link
        to="/entreprise/apprenants"
        className="group flex items-center gap-4 rounded-2xl bg-indigo-600 p-4 text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
          <SearchGlyph className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">Rechercher un apprenant</span>
          <span className="block text-sm text-indigo-100">Nom, prénom ou e-mail du badge</span>
        </span>
        <ArrowRightGlyph className="h-5 w-5 transition group-hover:translate-x-0.5" />
      </Link>

      {summary.isPending && <SkeletonRows count={2} />}
      {summary.isError && !consistent && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          <span>Vos passages n’ont pas pu être chargés.</span>
          <button type="button" onClick={() => void summary.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}
      {/* Contexte différent de l'accueil : sections masquées le temps d'une relecture (jamais un faux zéro). */}
      {summary.isSuccess && !consistent && (
        <p role="status" className="text-sm text-slate-500">
          Mise à jour de vos passages…
        </p>
      )}

      {consistent && data && (
        <>
          {summary.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <span>Actualisation impossible : vous voyez les derniers chiffres connus.</span>
              <button type="button" onClick={() => void summary.refetch()} className="cursor-pointer font-semibold underline">
                Réessayer
              </button>
            </div>
          )}
          {data.phase === 'day' && data.counts.to_evaluate > 0 && (
            <Link
              to="/entreprise/passages?status=a_evaluer"
              className="flex items-center gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100"
            >
              <AlertGlyph className="h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1 font-semibold">
                {data.counts.to_evaluate} entretien{data.counts.to_evaluate > 1 ? 's' : ''} à évaluer avant la fin de la journée
              </span>
              <span className="font-bold">Voir</span>
            </Link>
          )}
          {data.phase === 'after' && (
            <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-lg font-bold text-slate-900">L’événement est terminé</h2>
              <p className="text-slate-600">
                Vos passages restent consultables. Il n’est plus possible d’en démarrer, de les compléter ou de les modifier. Pour une correction, contactez l’administration.
              </p>
              {data.counts.to_evaluate > 0 && (
                <p className="font-semibold text-amber-800">
                  {data.counts.to_evaluate === 1 ? '1 passage est resté « À évaluer ».' : `${data.counts.to_evaluate} passages sont restés « À évaluer ».`}
                </p>
              )}
              <Link to="/entreprise/passages" className="flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white hover:bg-indigo-700">
                Voir mes passages
              </Link>
            </div>
          )}

          <section aria-labelledby="votre-journee" className="space-y-3">
            <h2 id="votre-journee" className="text-lg font-bold text-slate-900">
              Votre journée
            </h2>
            <Counters counts={data.counts} learnersLabel="apprenants rencontrés" />
          </section>

          {data.recent.length > 0 && (
            <section aria-labelledby="derniers-passages" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 id="derniers-passages" className="text-lg font-bold text-slate-900">
                  Derniers passages
                </h2>
                <Link to="/entreprise/passages" className="text-sm font-semibold text-indigo-700 hover:underline">
                  Tout voir
                </Link>
              </div>
              <ul className="space-y-2">
                {data.recent.map((row) => (
                  <li key={row.id}>
                    <Link
                      to={`/entreprise/entretien/${row.id}`}
                      state={{ listUrl: HOME }}
                      className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200 transition hover:ring-indigo-300"
                    >
                      <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">
                        {row.learner.first_name} {row.learner.last_name}
                      </span>
                      <span className="tabular-nums text-sm text-slate-500">{startTime(row, hhmm)}</span>
                      <StatusPill status={row.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Rappel du nombre de passages « À évaluer » sur l'écran « Apprenants » (critère d'ENT-07). Résumé inconnu,
 * en échec ou nul : rien n'est affiché (jamais un faux zéro).
 */
export function PassagesReminder() {
  const summary = usePassagesSummary()
  const data = summary.data
  // Résumé inconnu, en échec (même après un succès) ou nul : rien (revue du code T-33, constat 2).
  const count = data?.state === 'open' && !summary.isError ? data.counts.to_evaluate : 0
  if (count <= 0) return null
  return (
    <Link
      to="/entreprise/passages?status=a_evaluer"
      className="flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100"
    >
      <AlertGlyph className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 font-semibold">
        {count} passage{count > 1 ? 's' : ''} à évaluer
      </span>
      <span className="font-bold">Voir</span>
    </Link>
  )
}
