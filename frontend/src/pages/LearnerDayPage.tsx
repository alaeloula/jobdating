import { Link } from 'react-router'
import { formatDate as formatCvDate } from '../cv/api'
import { STATUS_LABEL, formatDate, useMyLearnerEvent } from '../events/api'
import { ParticipantProgram } from '../events/ProgramPanel'
import { LearnerCompanyCard, SuggestedCount } from '../learner/LearnerCompanyCard'
import { useMyCv } from '../learner/cv'

const button = 'min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50'

/** Nombre d'entreprises montrées dans « Ma journée » (maquette apprenant-01, DECISIONS du 01/12). */
const SUMMARY = 3

/**
 * État du CV (APP-00, APP-03) : requête indépendante de l'événement (T-40, plan v1.1, décision 8 et
 * constat 3). « Manquant » seulement sur une réponse réussie `null` ; en erreur, l'erreur du bloc
 * REMPLACE l'ancien état (jamais une ancienne disponibilité présentée comme vérifiée).
 */
function CvStatus() {
  const cv = useMyCv()
  if (cv.isPending) return <p className="text-sm text-slate-600">Vérification de votre CV…</p>
  if (cv.isError) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
        <span role="alert">L’état de votre CV n’a pas pu être vérifié.</span>
        <button type="button" onClick={() => void cv.refetch()} className="cursor-pointer font-semibold underline">
          Réessayer
        </button>
      </div>
    )
  }
  return cv.data ? (
    <p className="flex flex-wrap items-center gap-x-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 font-semibold text-emerald-800">
      <span>CV disponible pour les entreprises · ajouté le {formatCvDate(cv.data.added_at)}</span>
      <Link to="/mon-cv" className="text-sm underline">
        Voir mon CV
      </Link>
    </p>
  ) : (
    <p className="flex flex-wrap items-center gap-x-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 font-semibold text-amber-900">
      <span>CV manquant : contactez l’équipe CME</span>
      <Link to="/mon-cv" className="text-sm underline">
        Mon CV
      </Link>
    </p>
  )
}

/**
 * « Ma journée » (APP-00, maquette apprenant-01) : événement courant, état du CV, programme (T-15) et
 * les 3 premières entreprises (suggérées d'abord, T-45) avec « Tout voir (N) » vers « Entreprises »
 * (T-40). Aucune donnée d'évaluation, aucun contact d'entreprise.
 */
export default function LearnerDayPage() {
  const day = useMyLearnerEvent()
  const companies = day.data?.companies ?? []
  const suggestedCount = companies.filter((c) => c.suggested).length

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Ma journée</h1>
      {day.isPending && <p className="text-slate-600">Chargement…</p>}
      {day.isError && !day.data && (
        <div>
          <p role="alert" className="text-red-800">
            Votre journée n’a pas pu être chargée.
          </p>
          <button type="button" onClick={() => void day.refetch()} className={`${button} mt-2`}>
            Réessayer
          </button>
        </div>
      )}
      {day.isError && day.data != null && (
        // Revue du code T-45, constat 1 (et contre-revue : exclusif de l'erreur complète, y compris après « aucun
        // événement », `null`) : les dernières informations restent utiles (emplacements le
        // jour J) mais sont signalées comme anciennes, avec un nouvel essai.
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span>Actualisation impossible : vous voyez les dernières informations connues, qui peuvent avoir changé.</span>
          <button type="button" onClick={() => void day.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}
      {day.isSuccess && day.data === null && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">Aucun événement ne vous concerne pour le moment.</p>}

      {day.data && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
            {day.data.event.status === 'en_cours' ? 'Aujourd’hui' : STATUS_LABEL[day.data.event.status]}
          </span>
          <p className="mt-2 text-xl font-bold">{day.data.event.name}</p>
          <p className="text-slate-600">
            {formatDate(day.data.event.date)} · {day.data.event.location}
          </p>
          {day.data.event.description && <p className="mt-2 text-sm text-slate-600">{day.data.event.description}</p>}
        </div>
      )}

      {/* Toujours affiché, avec ou sans événement (décision 8). */}
      <CvStatus />

      {day.data && (
        <>
          <ParticipantProgram items={day.data.program} />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold">Entreprises présentes ({companies.length})</h2>
              <SuggestedCount count={suggestedCount} />
            </div>
            {companies.length > 0 && (
              <Link to="/ma-journee/entreprises" className="font-semibold text-indigo-700 underline">
                Tout voir ({companies.length})
              </Link>
            )}
          </div>
          {companies.length === 0 && <p className="text-slate-600">Les entreprises seront bientôt annoncées.</p>}
          {companies.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Entreprises présentes">
              {companies.slice(0, SUMMARY).map((c) => (
                <LearnerCompanyCard key={c.id} company={c} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
