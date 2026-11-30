import { useState } from 'react'
import { avatarColor, EMPTY_EVENT_LEARNER_FILTERS, initials, useDebouncedValue, useEventLearners, type EventLearner, type EventLearnerFilters } from '../companies/learnersApi'
import { formatDate, placementLabel } from '../events/api'
import { ApiError } from '../lib/api'
import type { ReferentialType } from '../referentials/config'
import { useReferentialOptions } from '../referentials/api'

const button = 'min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50'
const NO_RESULT = 'Aucun résultat ? L’apprenant n’est peut-être pas inscrit à l’événement : orientez-le vers l’équipe CME.'


/**
 * « Apprenants » de l'espace entreprise (ENT-02 ; maquettes entreprise-02 et entreprise-ordi-02 ;
 * plan T-23 v1.1). Inscrits de l'événement COURANT seulement ; le serveur reste juge du périmètre.
 * Rien n'est cliquable avant la fiche (T-24) ; « Rencontré × n » arrive avec T-30.
 */
export default function CompanyLearnersPage() {
  const [filters, setFilters] = useState<EventLearnerFilters>(EMPTY_EVENT_LEARNER_FILTERS)
  const [searchInput, setSearchInput] = useState('')
  const search = useDebouncedValue(searchInput)
  const effective = { ...filters, search }
  const key = JSON.stringify(effective)
  // Page choisie pour une recherche, des filtres ET un événement donnés : si l'un change (dont un
  // autre événement courant dans la réponse, revue constat 1), retour en page 1, sans effet React.
  const [paging, setPaging] = useState<{ key: string; event: number | null; page: number }>({ key, event: null, page: 1 })
  const [eventId, setEventId] = useState<number | null>(null)
  const page = paging.key === key && (paging.event === null || paging.event === eventId) ? paging.page : 1
  const list = useEventLearners(effective, page)
  const data = list.data
  // Seule une réponse RÉUSSIE et à jour fait foi (revue du code, constat 1) : ni une page en mémoire
  // pendant sa relecture, ni des données de remplacement, ni le cache gardé après un échec.
  const fresh = list.status === 'success' && !list.isFetching && !list.isPlaceholderData ? data : undefined
  if (fresh?.state === 'open') {
    if (fresh.event.id !== eventId) {
      // Autre événement : retour DURABLE en page 1 (l'ancienne page ne peut plus ressurgir).
      setEventId(fresh.event.id)
      if (eventId !== null) setPaging({ key, event: fresh.event.id, page: 1 })
    } else if (page > 1 && fresh.meta.current_page > fresh.meta.last_page) {
      // Page devenue hors limites (inscrits retirés entre-temps, constat 2) : dernière page valide.
      setPaging({ key, event: eventId, page: fresh.meta.last_page })
    }
  }

  const setPage = (next: number) => setPaging({ key, event: eventId, page: next })
  const change = (next: Partial<EventLearnerFilters>) => setFilters((f) => ({ ...f, ...next }))

  // Jamais de lignes d'un autre événement que le dernier connu (revue du plan, constat 1).
  const open = data?.state === 'open' && (eventId === null || data.event.id === eventId) ? data : null
  const switching = data?.state === 'open' && open === null && list.isFetching
  const rows = open?.data ?? []
  // Toute relecture d'une liste déjà affichée, même clé comprise (constat 3).
  const updating = list.isFetching && open !== null
  const place = open ? placementLabel(open.placement.floor, open.placement.table_label) : null

  return (
    <section className="space-y-4">
      <div>
        {open && (
          <p className="text-sm text-slate-600">
            {open.event.name} · {formatDate(open.event.date)}
            {place ? ` · ${place}` : ''}
          </p>
        )}
        <h1 className="text-2xl font-bold">Apprenants</h1>
      </div>

      <div className="space-y-2">
        <label htmlFor="learner-search" className="block text-sm font-semibold text-slate-700">
          Nom, prénom ou e-mail du badge
        </label>
        <input
          id="learner-search"
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          autoComplete="off"
          className="min-h-11 w-full rounded-xl border-2 border-indigo-600 px-4 text-base"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <FilterSelect type="filieres" label="Filière" all="toutes" value={filters.filiere_id} onChange={(v) => change({ filiere_id: v })} />
        <FilterSelect type="campus" label="Campus" all="tous" value={filters.campus_id} onChange={(v) => change({ campus_id: v })} />
        <FilterSelect type="classes" label="Classe" all="toutes" value={filters.class_id} onChange={(v) => change({ class_id: v })} />
        <FilterSelect type="promotions" label="Promotion" all="toutes" value={filters.promotion_id} onChange={(v) => change({ promotion_id: v })} />
        <button
          type="button"
          aria-pressed={filters.cv === 'with'}
          onClick={() => change({ cv: filters.cv === 'with' ? '' : 'with' })}
          className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${filters.cv === 'with' ? 'border-teal-700 bg-teal-50 text-teal-800' : 'border-slate-300 bg-white'}`}
        >
          CV disponible
        </button>
      </div>

      <p aria-live="polite" className="text-sm text-slate-600">
        {open ? `${open.meta.total} apprenant${open.meta.total > 1 ? 's' : ''} inscrit${open.meta.total > 1 ? 's' : ''} ${open.meta.total > 1 ? 'correspondent' : 'correspond'}` : ''}
        {updating ? ' · Mise à jour…' : ''}
      </p>

      {(list.isPending || switching) && <p className="text-slate-600">Chargement…</p>}
      {list.isError && !data && (
        <div>
          <p role="alert" className="text-red-800">
            {list.error instanceof ApiError ? list.error.message : 'La liste n’a pas pu être chargée.'}
          </p>
          <button type="button" className={`${button} mt-2`} onClick={() => void list.refetch()}>
            Réessayer
          </button>
        </div>
      )}
      {list.isError && data && (
        <p role="alert" className="text-sm text-red-800">
          La liste n’a pas pu être mise à jour.{' '}
          <button type="button" className="font-semibold underline" onClick={() => void list.refetch()}>
            Réessayer
          </button>
        </p>
      )}
      {data?.state === 'not_participating' && (
        <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
          Votre entreprise ne participe pas à l’événement de cette année. Contactez l’équipe d’organisation si vous pensez qu’il s’agit d’une erreur.
        </p>
      )}

      {open && rows.length > 0 && (
        <>
          <ul className="space-y-3 md:hidden" aria-label="Apprenants inscrits">
            {rows.map((l) => (
              <li key={l.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <Avatar learner={l} />
                <div className="min-w-0 flex-1">
                  <p className="break-words font-bold">
                    {l.first_name} {l.last_name}
                  </p>
                  <p className="text-sm text-slate-600">
                    {l.filiere.label} · {l.campus.label}
                  </p>
                  {l.email && <p className="break-all text-sm text-slate-600">{l.email}</p>}
                  {l.has_cv && <CvBadge />}
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Apprenants inscrits</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3">Apprenant</th>
                  <th className="px-4 py-3">Filière</th>
                  <th className="px-4 py-3">Campus</th>
                  <th className="px-4 py-3">Classe</th>
                  <th className="px-4 py-3">CV</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 align-middle">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar learner={l} />
                        <div className="min-w-0">
                          <p className="break-words font-semibold">
                            {l.first_name} {l.last_name}
                          </p>
                          {l.email && <p className="break-all text-slate-600">{l.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{l.filiere.label}</td>
                    <td className="px-4 py-3">{l.campus.label}</td>
                    <td className="px-4 py-3">{l.school_class.label}</td>
                    <td className="px-4 py-3">{l.has_cv ? <CvBadge /> : <span className="text-slate-500">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {open && (open.meta.total === 0 || rows.length > 0) && <p className="text-sm text-slate-600">{open.meta.total === 0 ? NO_RESULT : 'L’e-mail du badge distingue deux homonymes.'}</p>}

      {open && (open.meta.last_page > 1 || open.meta.current_page > 1) && (
        <nav aria-label="Pagination" className="flex items-center gap-2">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          <span className="text-sm">
            Page {open.meta.current_page} sur {open.meta.last_page}
          </span>
          <button type="button" className={button} disabled={page >= open.meta.last_page} onClick={() => setPage(page + 1)}>
            Suivant
          </button>
        </nav>
      )}
    </section>
  )
}

function Avatar({ learner }: { learner: EventLearner }) {
  return (
    <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${avatarColor(learner.id)}`}>
      {initials(learner.first_name, learner.last_name)}
    </span>
  )
}

function CvBadge() {
  return <span className="mt-1 inline-block rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-800">CV disponible</span>
}

/** Filtre alimenté par un référentiel (RG-ENT-03), valeurs inactives comprises et signalées (décision 8). */
function FilterSelect({ type, label, all, value, onChange }: { type: ReferentialType; label: string; all: string; value: string; onChange: (value: string) => void }) {
  const options = useReferentialOptions(type, true)
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="min-h-9 rounded-full border border-slate-300 bg-white px-3 text-sm">
      <option value="">
        {label} : {all}
      </option>
      {(options.data ?? []).map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
          {o.active ? '' : ' (inactive)'}
        </option>
      ))}
    </select>
  )
}

