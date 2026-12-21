import { useMe } from '../auth/queries'
import { STATUS_LABEL, formatDate } from '../events/api'
import { ProgramSection } from '../events/ProgramPanel'
import { useCurrentProgram } from '../events/program'

/**
 * « Programme » de la CME (gestion) et de la Direction (lecture seule) : l'événement COURANT (décision
 * du 01/12). L'administrateur gère le programme depuis « Événement et programme ». Le serveur reste juge.
 */
export default function ProgramPage() {
  const { data: me } = useMe()
  const program = useCurrentProgram()
  const event = program.data?.event ?? null
  const editable = me?.role === 'cme' && event !== null && !event.archived

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Programme de la journée</h1>
        <p className="text-slate-600">{me?.role === 'cme' ? 'Ajoutez, modifiez ou supprimez les créneaux de l’événement courant.' : 'Programme de l’événement courant, en lecture seule.'}</p>
      </div>

      {program.isPending && <p className="text-slate-600">Chargement…</p>}
      {/* Erreur complète, y compris après « aucun événement courant » (null) : une seule alerte (comme T-45). */}
      {program.isError && !program.data && (
        <div>
          <p role="alert" className="text-red-800">
            Le programme n’a pas pu être chargé.
          </p>
          <button
            type="button"
            className="mt-2 min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50"
            onClick={() => void program.refetch()}
          >
            Réessayer
          </button>
        </div>
      )}
      {program.isSuccess && program.data === null && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">Aucun événement courant pour le moment.</p>}

      {event && program.data && (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xl font-bold">{event.name}</p>
            <p className="text-slate-600">
              {formatDate(event.date)} · {event.location} · {STATUS_LABEL[event.status]}
              {event.archived ? ' · Archivé' : ''}
            </p>
          </div>
          {/* Clé par événement : un changement d'événement courant remet le bloc à zéro (revue du plan, constat 3). */}
          <ProgramSection key={event.id} query={program} eventId={event.id} editable={editable} />
        </>
      )}
    </div>
  )
}
