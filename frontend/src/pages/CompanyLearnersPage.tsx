import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import CompanyLearnerDialog from '../companies/CompanyLearnerDialog'
import { eventLearnersQuery, useDebouncedValue, useEventLearners, type EventLearnerFilters } from '../companies/learnersApi'
import { AlertGlyph, ArrowRightGlyph, Avatar, CalendarGlyph, CapGlyph, CheckGlyph, ChevronGlyph, CvBadge, EmptyState, FileGlyph, GridGlyph, ListGlyph, MeetingBadge, PinGlyph, SearchGlyph, SkeletonRows, UsersGlyph, XGlyph } from '../companies/ui'
import { formatDate, placementLabel } from '../events/api'
import { ApiError } from '../lib/api'
import type { ReferentialType } from '../referentials/config'
import { useReferentialOptions } from '../referentials/api'

const secondary = 'min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50'
const primary = 'min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700'
/** Cellule d'une ligne détachée : fond blanc, bordures haut / bas, survol et focus colorés. */
const cell = 'border-y border-slate-200 bg-white px-5 py-4 shadow-sm transition-colors group-hover:border-indigo-300 group-hover:bg-indigo-50/60 group-focus-within:border-indigo-300 group-focus-within:bg-indigo-50/60'
const NO_RESULT = 'Aucun résultat ? L’apprenant n’est peut-être pas inscrit à l’événement : orientez-le vers l’équipe CME.'

type View = 'table' | 'cards'
const VIEW_KEY = 'jobdating.apprenants.vue'

/**
 * Présentation choisie sur ordinateur (tableau ou cartes), mémorisée dans ce navigateur seulement.
 * Cartes par défaut (T-48, demande du 01/12) ; un « Tableau » déjà choisi sur l'appareil est respecté.
 */
function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'cards'
  } catch {
    return 'cards'
  }
}

/** État de la liste lu dans l'adresse (plan T-24 v1.1, § 3.4) : il survit à l'aller-retour vers la fiche. */
function fromParams(params: URLSearchParams): { filters: EventLearnerFilters; search: string; page: number; event: number | null } {
  const get = (key: string) => params.get(key) ?? ''
  const page = Number(params.get('page'))
  const event = Number(params.get('evt'))
  return {
    // Dernier événement connu (revue du code T-24, constat 1) : sert seulement à détecter un changement
    // de courant au retour d'une fiche ; jamais envoyé au serveur, qui reste juge du périmètre.
    event: Number.isInteger(event) && event > 0 ? event : null,
    filters: { search: '', filiere_id: get('filiere_id'), campus_id: get('campus_id'), class_id: get('class_id'), promotion_id: get('promotion_id'), cv: get('cv') === 'with' ? 'with' : '' },
    search: get('search'),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  }
}

/**
 * « Apprenants » de l'espace entreprise (ENT-02 ; maquettes entreprise-02 et entreprise-ordi-02 ;
 * plan T-23 v1.1). Inscrits de l'événement COURANT seulement ; le serveur reste juge du périmètre.
 * Chaque ligne ouvre la fiche (T-24) : fenêtre sur ordinateur, page sur mobile. « Rencontré × n » : T-30.
 */
export default function CompanyLearnersPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  // Message laissé par l'écran d'entretien (T-30) : lu une seule fois, à l'arrivée.
  const location = useLocation()
  const [notice, setNotice] = useState<string | null>(() => {
    const text = (location.state as { passageNotice?: unknown } | null)?.passageNotice
    return typeof text === 'string' ? text : null
  })
  // Le message n'est montré qu'une fois : il est retiré de l'historique (pas de retour au rechargement).
  useEffect(() => {
    if ((location.state as { passageNotice?: unknown } | null)?.passageNotice !== undefined) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
    }
  }, [location, navigate])
  const [initial] = useState(() => fromParams(params))
  const [filters, setFilters] = useState<EventLearnerFilters>(initial.filters)
  const [searchInput, setSearchInput] = useState(initial.search)
  const search = useDebouncedValue(searchInput)
  const effective = { ...filters, search }
  const key = JSON.stringify(effective)
  // Page choisie pour une recherche, des filtres ET un événement donnés : si l'un change (dont un
  // autre événement courant dans la réponse, revue constat 1), retour en page 1, sans effet React.
  const [paging, setPaging] = useState<{ key: string; event: number | null; page: number }>({ key, event: initial.event, page: initial.page })
  const [opened, setOpened] = useState<{ id: number; returnTo: HTMLElement | null } | null>(null)
  const [view, setViewState] = useState<View>(readView)
  const setView = (next: View) => {
    setViewState(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // Stockage indisponible : choix gardé jusqu'au rechargement seulement.
    }
  }
  const [eventId, setEventId] = useState<number | null>(initial.event)
  const page = paging.key === key && (paging.event === null || paging.event === eventId) ? paging.page : 1
  const list = useEventLearners(effective, page)
  /** Adresse de la liste : recherche, filtres, page et dernier événement connu (`evt`). */
  const address = (text: string, atPage: number) => {
    const built = new URLSearchParams(eventLearnersQuery({ ...filters, search: text }, atPage).slice(1))
    if (eventId !== null) built.set('evt', String(eventId))
    return built.toString()
  }
  const query = address(search, page)

  // L'adresse suit la recherche, les filtres et la page (sans nouvelle entrée d'historique).
  const current = params.toString()
  useEffect(() => {
    if (query !== current) setParams(new URLSearchParams(query), { replace: true })
  }, [query, current, setParams])

  /** Fiche : fenêtre sur ordinateur (≥ 768 px, choisi au clic), page sur mobile. */
  const openSheet = (id: number, origin: HTMLElement) => {
    setGone(false)
    if (window.matchMedia('(min-width: 768px)').matches) {
      setOpened({ id, returnTo: origin })
      return
    }
    // Saisie en cours enregistrée AVANT de quitter la liste, sans attendre le délai de recherche
    // (revue du code T-24, constat 2) ; une recherche pas encore lancée repart en page 1.
    const listSearch = address(searchInput, searchInput === search ? page : 1)
    navigate({ search: listSearch }, { replace: true })
    // Adresse de la liste transmise à la fiche, puis à l'écran d'entretien (retour avec les filtres, T-30).
    navigate(`/entreprise/apprenants/${id}`, { state: { fromList: true, listUrl: `/entreprise/apprenants${listSearch ? `?${listSearch}` : ''}` } })
  }

  // Apprenant devenu indisponible pendant la fenêtre (revue du code T-24, constat 3) : fenêtre fermée,
  // message au-dessus de la liste, qui reçoit le focus (la ligne d'origine a pu disparaître).
  const [gone, setGone] = useState(false)
  const goneRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (gone) goneRef.current?.focus()
  }, [gone])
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
  const activeFilters = Boolean(filters.filiere_id || filters.campus_id || filters.class_id || filters.promotion_id || filters.cv || searchInput)
  const reset = () => {
    setFilters({ search: '', filiere_id: '', campus_id: '', class_id: '', promotion_id: '', cv: '' })
    setSearchInput('')
  }
  const total = open?.meta.total ?? 0
  const countText = `${total} apprenant${total > 1 ? 's' : ''} inscrit${total > 1 ? 's' : ''} ${total > 1 ? 'correspondent' : 'correspond'}`

  /** Ligne du tableau : toute la ligne s'ouvre à la souris ; le bouton du nom sert au clavier. */
  const openFromRow = (id: number, row: HTMLElement) => {
    const target = row.querySelector<HTMLElement>('button[data-open]')
    openSheet(id, target ?? row)
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Apprenants</h1>
          <p className="mt-1 text-slate-600">Retrouvez un apprenant grâce aux informations de son badge.</p>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-200">
              <CalendarGlyph className="h-4 w-4 text-indigo-600" />
              {open.event.name} · {formatDate(open.event.date)}
            </span>
            {place && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-800 ring-1 ring-indigo-200">
                <PinGlyph className="h-4 w-4" />
                {place}
              </span>
            )}
          </div>
        )}
      </header>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <label htmlFor="learner-search" className="block text-sm font-semibold text-slate-700">
          Nom, prénom ou e-mail du badge
        </label>
        <div className="relative">
          <SearchGlyph className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            id="learner-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            autoComplete="off"
            placeholder="Ex. : Yasmine, Martin, prenom.nom@…"
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pl-12 pr-12 text-base outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-100 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => setSearchInput('')}
              className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              <XGlyph />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect type="filieres" label="Filière" all="toutes" value={filters.filiere_id} onChange={(v) => change({ filiere_id: v })} />
          <FilterSelect type="campus" label="Campus" all="tous" value={filters.campus_id} onChange={(v) => change({ campus_id: v })} />
          <FilterSelect type="classes" label="Classe" all="toutes" value={filters.class_id} onChange={(v) => change({ class_id: v })} />
          <FilterSelect type="promotions" label="Promotion" all="toutes" value={filters.promotion_id} onChange={(v) => change({ promotion_id: v })} />
          <button
            type="button"
            aria-pressed={filters.cv === 'with'}
            onClick={() => change({ cv: filters.cv === 'with' ? '' : 'with' })}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition ${filters.cv === 'with' ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'}`}
          >
            <FileGlyph className="h-4 w-4" />
            CV disponible
          </button>
          {activeFilters && (
            <button type="button" onClick={reset} className="ml-auto cursor-pointer text-sm font-semibold text-indigo-700 underline-offset-4 hover:underline">
              Réinitialiser les filtres
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-6 flex-wrap items-center gap-2 text-sm text-slate-600" aria-live="polite">
        {open && (
          <span className="inline-flex items-center gap-1.5">
            <UsersGlyph className="h-4 w-4 text-slate-400" />
            <span>{countText}</span>
          </span>
        )}
        {updating && <span className="text-indigo-700"> · Mise à jour…</span>}
        {open && rows.length > 0 && (
          <div role="group" aria-label="Affichage" className="ml-auto hidden items-center gap-1 rounded-full bg-slate-100 p-1 lg:inline-flex">
            {(
              [
                ['table', 'Tableau', <ListGlyph key="t" />],
                ['cards', 'Cartes', <GridGlyph key="c" />],
              ] as const
            ).map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                onClick={() => setView(value)}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition ${view === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200 motion-safe:animate-fade-in">
          <CheckGlyph className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Fermer le message" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-emerald-800 hover:bg-emerald-100">
            <XGlyph className="h-4 w-4" />
          </button>
        </p>
      )}
      {gone && (
        <p ref={goneRef} tabIndex={-1} role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 focus:outline-none">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          Cet apprenant n’est plus disponible. La liste a été mise à jour.
        </p>
      )}
      {(list.isPending || switching) && <SkeletonRows />}
      {list.isError && !data && (
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="La liste n’a pas pu être chargée." tone="error">
          <p role="alert" className="text-sm text-red-800">
            {list.error instanceof ApiError ? list.error.message : 'Une erreur est survenue.'}
          </p>
          <button type="button" className={primary} onClick={() => void list.refetch()}>
            Réessayer
          </button>
        </EmptyState>
      )}
      {list.isError && data && (
        <p role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          La liste n’a pas pu être mise à jour.
          <button type="button" className="cursor-pointer font-semibold underline" onClick={() => void list.refetch()}>
            Réessayer
          </button>
        </p>
      )}
      {data?.state === 'not_participating' && (
        <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Aucun événement pour votre entreprise">
          <p className="max-w-md text-sm text-slate-600">
            Votre entreprise ne participe pas à l’événement de cette année. Contactez l’équipe d’organisation si vous pensez qu’il s’agit d’une erreur.
          </p>
        </EmptyState>
      )}

      {open && rows.length > 0 && (
        <>
          <ul className="space-y-3 lg:hidden" aria-label="Apprenants inscrits">
            {rows.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  aria-label={`Voir la fiche de ${l.first_name} ${l.last_name}`}
                  onClick={(e) => openSheet(l.id, e.currentTarget)}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-indigo-300 hover:shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 active:scale-[0.99]"
                >
                  <Avatar id={l.id} first={l.first_name} last={l.last_name} size="md" />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="block break-words font-bold text-slate-900">
                      {l.first_name} {l.last_name}
                    </span>
                    <span className="block text-sm text-slate-600">
                      {l.filiere.label} · {l.campus.label}
                    </span>
                    {l.email && <span className="block break-all text-sm text-slate-500">{l.email}</span>}
                    {(l.has_cv || l.meetings > 0) && (
                      <span className="flex flex-wrap gap-1.5 pt-1">
                        {l.meetings > 0 && <MeetingBadge count={l.meetings} />}
                        {l.has_cv && <CvBadge />}
                      </span>
                    )}
                  </span>
                  <ChevronGlyph className="h-5 w-5 shrink-0 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
          {view === 'cards' && (
            <ul aria-label="Apprenants inscrits, vue en cartes" className="hidden gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-3">
              {rows.map((l) => (
                <li key={l.id}>
                  <article
                    onClick={(e) => openFromRow(l.id, e.currentTarget)}
                    className="group flex h-full cursor-pointer flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md focus-within:border-indigo-400 motion-reduce:hover:translate-y-0"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <Avatar id={l.id} first={l.first_name} last={l.last_name} size="md" square />
                      <span className="flex flex-col items-end gap-1.5">
                        {l.meetings > 0 && <MeetingBadge count={l.meetings} />}
                        {l.has_cv && <CvBadge />}
                      </span>
                    </div>
                    <h2 className="mt-3 break-words text-base font-bold text-slate-900 group-hover:text-indigo-800">
                      {l.first_name} {l.last_name}
                    </h2>
                    <p className="text-sm text-slate-600">
                      {l.filiere.label} · {l.campus.label}
                    </p>
                    {l.email && <p className="mt-0.5 break-all text-sm text-slate-500">{l.email}</p>}
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <CapGlyph className="h-4 w-4 text-slate-400" />
                        {l.school_class.label}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarGlyph className="h-4 w-4 text-slate-400" />
                        {l.promotion.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-open
                      aria-label={`Voir la fiche de ${l.first_name} ${l.last_name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        openSheet(l.id, e.currentTarget)
                      }}
                      className="mt-4 inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-slate-300 text-sm font-semibold text-slate-700 transition group-hover:border-indigo-400 group-hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200"
                    >
                      Voir la fiche
                      <ArrowRightGlyph className="h-4 w-4 transition group-hover:translate-x-0.5" />
                    </button>
                  </article>
                </li>
              ))}
            </ul>
          )}
          {view === 'table' && (
            // Lignes détachées et espacées (retour des tests fonctionnels du 30/11) : une carte par ligne.
            <div className="hidden max-w-full overflow-x-auto lg:block">
              <table className="w-full border-separate border-spacing-y-3 text-left text-sm">
                <caption className="sr-only">Apprenants inscrits</caption>
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 pb-0 pt-1 font-semibold">Apprenant</th>
                    <th className="px-5 pb-0 pt-1 font-semibold">Filière</th>
                    <th className="px-5 pb-0 pt-1 font-semibold">Campus</th>
                    <th className="px-5 pb-0 pt-1 font-semibold">Classe</th>
                    <th className="px-5 pb-0 pt-1 font-semibold">CV</th>
                    <th className="px-5 pb-0 pt-1 font-semibold">Rencontres</th>
                    <th className="w-10 px-3 pb-0 pt-1">
                      <span className="sr-only">Ouvrir</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                {rows.map((l) => (
                  <tr key={l.id} onClick={(e) => openFromRow(l.id, e.currentTarget)} className="group cursor-pointer">
                    <td className={`${cell} rounded-l-2xl border-l`}>
                      <div className="flex items-center gap-3">
                        <Avatar id={l.id} first={l.first_name} last={l.last_name} />
                        <div className="min-w-0">
                          <button
                            type="button"
                            data-open
                            aria-label={`Voir la fiche de ${l.first_name} ${l.last_name}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              openSheet(l.id, e.currentTarget)
                            }}
                            className="cursor-pointer break-words rounded text-left font-semibold text-slate-900 group-hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                          >
                            {l.first_name} {l.last_name}
                          </button>
                          {l.email && <p className="break-all text-slate-500">{l.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td className={`${cell} text-slate-700`}>{l.filiere.label}</td>
                    <td className={`${cell} text-slate-700`}>{l.campus.label}</td>
                    <td className={`${cell} text-slate-700`}>{l.school_class.label}</td>
                    <td className={cell}>{l.has_cv ? <CvBadge /> : <span className="text-slate-400">—</span>}</td>
                    <td className={cell}>{l.meetings > 0 ? <MeetingBadge count={l.meetings} /> : <span className="text-slate-400">—</span>}</td>
                    <td className={`${cell} rounded-r-2xl border-r !px-3 text-slate-300 group-hover:text-indigo-600`}>
                      <ChevronGlyph className="h-5 w-5 transition group-hover:translate-x-0.5" />
                    </td>
                  </tr>
                ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-sm text-slate-500">L’e-mail du badge distingue deux homonymes.</p>
        </>
      )}

      {open && total === 0 && (
        <EmptyState icon={<SearchGlyph className="h-6 w-6" />} title="Aucun apprenant ne correspond">
          <p className="max-w-md text-sm text-slate-600">{NO_RESULT}</p>
          {activeFilters && (
            <button type="button" onClick={reset} className={secondary}>
              Réinitialiser les filtres
            </button>
          )}
        </EmptyState>
      )}

      {open && (open.meta.last_page > 1 || open.meta.current_page > 1) && (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200">
          <button type="button" className={secondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Précédent
          </button>
          <span className="text-sm text-slate-600">
            Page {open.meta.current_page} sur {open.meta.last_page}
          </span>
          <button type="button" className={secondary} disabled={page >= open.meta.last_page} onClick={() => setPage(page + 1)}>
            Suivant
          </button>
        </nav>
      )}
      {opened && (
        <CompanyLearnerDialog
          key={opened.id}
          id={opened.id}
          returnTo={opened.returnTo}
          onClose={() => setOpened(null)}
          onGone={() => {
            setOpened(null)
            setGone(true)
          }}
        />
      )}
    </section>
  )
}

/** Filtre en pastille, alimenté par un référentiel (RG-ENT-03), valeurs inactives comprises et signalées. */
function FilterSelect({ type, label, all, value, onChange }: { type: ReferentialType; label: string; all: string; value: string; onChange: (value: string) => void }) {
  const options = useReferentialOptions(type, true)
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`min-h-9 cursor-pointer appearance-none rounded-full border py-1.5 pl-3.5 pr-9 text-sm font-medium transition ${value ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'}`}
      >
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
      <ChevronGlyph className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rotate-90 text-slate-500" />
    </div>
  )
}
