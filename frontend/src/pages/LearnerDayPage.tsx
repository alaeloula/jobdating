import { SparkGlyph } from '../companies/ui'
import { STATUS_LABEL, formatDate, useMyLearnerEvent } from '../events/api'
import { ParticipantProgram } from '../events/ProgramPanel'

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('')
}

/** Raison d'une suggestion (T-45) : seulement ce que l'apprenant a ET que l'entreprise recherche. */
function reasonText(reasons: { filiere: string | null; competences: string[] }): string {
  const parts: string[] = []
  if (reasons.filiere) parts.push(`Votre filière : ${reasons.filiere}`)
  if (reasons.competences.length > 0) parts.push(`${reasons.competences.length > 1 ? 'Vos compétences' : 'Votre compétence'} : ${reasons.competences.join(', ')}`)
  return parts.join(' · ')
}

/**
 * « Ma journée » (APP-00, maquette apprenant-01) : événement courant et entreprises présentes, les
 * suggérées en premier (T-45, badge rouge et raison), programme de la journée (T-15). Aucune donnée d'évaluation, aucun contact d'entreprise.
 */
export default function LearnerDayPage() {
  const day = useMyLearnerEvent()
  const suggestedCount = day.data?.companies.filter((c) => c.suggested).length ?? 0

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Ma journée</h1>
      {day.isPending && <p className="text-slate-600">Chargement…</p>}
      {day.isError && !day.data && (
        <div>
          <p role="alert" className="text-red-800">
            Votre journée n’a pas pu être chargée.
          </p>
          <button type="button" onClick={() => void day.refetch()} className="mt-2 min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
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
        <>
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

          <ParticipantProgram items={day.data.program} />

          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">Entreprises présentes ({day.data.companies.length})</h2>
            {suggestedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-800 ring-1 ring-red-200">
                <SparkGlyph className="h-3.5 w-3.5" />
                dont {suggestedCount} suggérée{suggestedCount > 1 ? 's' : ''} pour vous
              </span>
            )}
          </div>
          {day.data.companies.length === 0 && <p className="text-slate-600">Les entreprises seront bientôt annoncées.</p>}
          <ul className="space-y-3" aria-label="Entreprises présentes">
            {day.data.companies.map((c) => {
              const place = [c.floor ? `Étage ${c.floor}` : null, c.table_label].filter(Boolean).join(' · ')
              return (
                <li
                  key={c.id}
                  className={`rounded-2xl border bg-white p-4 shadow-sm ${c.suggested ? 'border-red-200 ring-1 ring-red-100' : 'border-slate-200'}`}
                >
                  <div className="flex items-start gap-3">
                    <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-100 font-bold text-indigo-800">
                      {initials(c.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        {/* Revue du code T-45, constat 2 : nom et emplacement bornés à la carte (valeurs longues autorisées). */}
                        <p className="min-w-0 max-w-full break-words font-semibold text-slate-900 [overflow-wrap:anywhere]">{c.name}</p>
                        {place && <span className="min-w-0 max-w-full rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold [overflow-wrap:anywhere]">{place}</span>}
                      </div>
                      <p className="text-sm text-slate-600">{c.sector ?? 'Secteur non renseigné'}</p>
                      {c.suggested && (
                        <div className="mt-2 space-y-1">
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
                            <SparkGlyph className="h-3 w-3" />
                            Suggérée pour vous
                          </span>
                          <p className="break-words text-sm text-red-900 [overflow-wrap:anywhere]">{reasonText(c.reasons)}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
