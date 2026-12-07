import { useMe } from '../auth/queries'
import CompanyDay from '../companies/CompanyDay'
import PassageNotice from '../companies/PassageNotice'
import { usePassageNotice } from '../companies/usePassageNotice'
import { formatDate, placementLabel, useMyCompanyEvent } from '../events/api'
import { ParticipantProgram } from '../events/ProgramPanel'

/**
 * Accueil de l'entreprise (ENT-01, maquette entreprise-ordi-01) : uniquement l'événement COURANT
 * (décisions 10 et 12 du 23/11), la journée de l'entreprise (T-33 : recherche, à évaluer, compteurs, derniers
 * passages, fin de l'événement) et le programme (T-15).
 */
export default function CompanyHomePage() {
  const { data: me } = useMe()
  const event = useMyCompanyEvent()
  const place = event.data ? placementLabel(event.data.floor, event.data.table_label) : null
  // Retour d'un passage ouvert depuis « Derniers passages » (revue du code T-33, constat 3).
  const [notice, setNotice] = usePassageNotice()

  return (
    <section>
      <h1 className="text-3xl font-bold">Bonjour, {`${me?.first_name ?? ''} ${me?.last_name ?? ''}`.trim()}</h1>
      {notice && (
        <div className="mt-3">
          <PassageNotice notice={notice} onClose={() => setNotice(null)} />
        </div>
      )}
      {event.isPending && <p className="mt-2 text-slate-600">Chargement…</p>}
      {/* Erreur complète seulement sans données ; sinon dernières informations signalées (revue du plan T-15, constat 3). */}
      {event.isError && !event.data && (
        <div className="mt-3">
          <p role="alert" className="text-red-800">
            L’événement n’a pas pu être chargé.
          </p>
          <button type="button" onClick={() => void event.refetch()} className="mt-2 min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
            Réessayer
          </button>
        </div>
      )}
      {event.isError && event.data && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span>Actualisation impossible : vous voyez les dernières informations connues, qui peuvent avoir changé.</span>
          <button type="button" onClick={() => void event.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}
      {event.data && (
        <>
          <p className="mt-2 text-slate-600">
            {event.data.name} · {formatDate(event.data.date)} · {event.data.location} · Votre emplacement : {place ?? 'à venir'}
          </p>
          <div className="mt-5 max-w-3xl space-y-6">
            <CompanyDay eventId={event.data.id} />
            <ParticipantProgram items={event.data.program} />
          </div>
        </>
      )}
      {event.isSuccess && event.data === null && (
        <p className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
          Votre entreprise ne participe pas à l’événement de cette année. Contactez l’équipe d’organisation si vous pensez qu’il s’agit d’une erreur.
        </p>
      )}
    </section>
  )
}

/** Encadré du menu (entreprise-ordi-01) ; rien tant que l'entreprise n'a pas d'événement courant. */
export function CompanyEventCard() {
  const { data } = useMyCompanyEvent()
  if (!data) return null

  return (
    <div className="mt-5 rounded-2xl bg-slate-100 p-4 text-sm" data-testid="company-event-card">
      <p className="font-bold">{data.name}</p>
      <p className="text-slate-600">
        {formatDate(data.date)}
        {data.table_label ? ` · Table ${data.table_label}` : ''}
      </p>
    </div>
  )
}
