import { Link, useSearchParams } from 'react-router'
import { useMe } from '../auth/queries'
import FilterSelect, { ChoiceSelect } from '../companies/FilterSelect'
import {
  EMPTY_FILTERS,
  filtersFrom,
  outcomeText,
  passageActionLabel,
  passagesExportUrl,
  passagesQuery,
  rankLabel,
  useMyPassages,
  type LearnerRow,
  type PassageFilters,
  type PassageList,
  type PassageRow,
} from '../companies/myPassagesApi'
import { hhmm } from '../companies/passagesApi'
import PassageNotice from '../companies/PassageNotice'
import { usePassageNotice } from '../companies/usePassageNotice'
import { AlertGlyph, Avatar, ClipboardGlyph, EmptyState, ListGlyph, SkeletonRows, UsersGlyph } from '../companies/ui'
import ExportMenu from '../exports/ExportMenu'
import AdminMention from '../lib/AdminMention'
import { ApiError } from '../lib/api'
import { startTime, timeKnown } from '../lib/passageTime'

const OUTCOME_OPTIONS = [
  { value: 'retenu', label: 'Adéquat' },
  { value: 'a_l_etude', label: 'À l’étude' },
  { value: 'non_retenu', label: 'Non adéquat' },
  { value: 'none', label: 'Non renseignée' },
]

const TABS = [
  { value: '', label: 'Tous', count: 'all' },
  { value: 'a_evaluer', label: 'À évaluer', count: 'a_evaluer' },
  { value: 'evalue', label: 'Évalués', count: 'evalue' },
] as const

/**
 * « Mes passages » (ENT-07 ; maquettes entreprise-07 et entreprise-ordi-04 ; plan T-33 v1.2, § 3.2). Passages
 * de l'entreprise dans l'événement COURANT ; filtres et vue dans l'adresse (retrouvés au retour d'un passage).
 * Chaque bouton ouvre le passage EXISTANT (Compléter / Modifier / Voir) : jamais de création.
 */
export default function CompanyPassagesPage() {
  const [params, setParams] = useSearchParams()
  const filters = filtersFrom(params)
  const list = useMyPassages(filters)
  const listUrl = `/entreprise/passages${passagesQuery(filters)}`

  // Message laissé par l'écran d'entretien (Terminer, Enregistrer, Annuler) : lu une seule fois.
  const [notice, setNotice] = usePassageNotice()

  const change = (patch: Partial<PassageFilters>) => setParams(new URLSearchParams(passagesQuery({ ...filters, ...patch }).slice(1)), { replace: true })
  const filtered = Boolean(filters.filiere_id || filters.campus_id || filters.outcome)
  const data = list.data
  // Nouveau filtre en cours de chargement (revue du code T-33, constat 1) : les données affichées sont celles
  // de l'ANCIEN filtre ; ni lignes, ni compteurs, ni nombres d'onglets ne sont montrés comme les nouveaux.
  const stale = list.isPlaceholderData
  const canExport = useMe().data?.permissions.includes('exports.create') ?? false

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Mes passages</h1>
        <p className="mt-1 text-sm text-slate-600">Uniquement les passages de votre entreprise{data?.event ? ` · ${data.event.name}` : ''}</p>
      </header>

      <PassageNotice notice={notice} onClose={() => setNotice(null)} />

      {list.isPending && <SkeletonRows />}

      {list.isError && !data && (
        <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Vos passages n’ont pas pu être chargés." tone="error">
          <p role="alert" className="text-sm text-red-800">
            {list.error instanceof ApiError ? list.error.message : 'Une erreur est survenue.'}
          </p>
          <button type="button" onClick={() => void list.refetch()} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
            Réessayer
          </button>
        </EmptyState>
      )}

      {data?.state === 'not_participating' && (
        <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">
          Votre entreprise ne participe pas à l’événement de cette année : aucun passage à afficher.
        </p>
      )}

      {data?.state === 'open' && (
        <>
          {list.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <AlertGlyph className="h-4 w-4 shrink-0" />
              <span>Actualisation impossible : vous voyez la dernière liste chargée, qui peut avoir changé.</span>
              <button type="button" onClick={() => void list.refetch()} className="cursor-pointer font-semibold underline">
                Réessayer
              </button>
            </div>
          )}
          {stale ? <div aria-hidden="true" className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" /> : <Counters counts={data.counts} />}

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
            <div role="group" aria-label="Statut" className="grid w-full shrink-0 grid-cols-3 rounded-xl bg-slate-200/70 p-1 sm:inline-grid sm:w-auto">
              {TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={filters.status === tab.value}
                  onClick={() => change({ status: tab.value })}
                  className={`min-h-9 cursor-pointer whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition ${filters.status === tab.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  {tab.label}
                  {stale ? '' : ` (${data.tabs[tab.count]})`}
                </button>
              ))}
            </div>
            <div className="ml-auto">
              {canExport && (
                <ExportMenu
                  options={[
                    { key: 'csv', label: 'CSV (.csv)', hint: filters.view === 'learners' ? 'Vue par apprenant, filtres actifs' : 'Liste des passages, filtres actifs', format: 'csv', path: passagesExportUrl(filters, 'csv', data.event?.id ?? null) },
                    { key: 'xlsx', label: 'Excel (.xlsx)', hint: filters.view === 'learners' ? 'Vue par apprenant, filtres actifs' : 'Liste des passages, filtres actifs', format: 'xlsx', path: passagesExportUrl(filters, 'xlsx', data.event?.id ?? null) },
                  ]}
                  // Liste affichée pas encore à jour des filtres : pas d'export (revue du code T-61, constat 2).
                  unavailable={list.isError ? 'Liste non actualisée : réessayez.' : stale || list.isFetching ? 'Mise à jour de la liste…' : undefined}
                  // Refus 409 (événement courant changé depuis l'affichage) : liste relue (2e contre-revue, constat 2).
                  onSettled={(error) => {
                    if (error?.status === 409) void list.refetch()
                  }}
                />
              )}
            </div>
            </div>
            {/* Téléphone : une seule ligne qui défile ; ordinateur : retour à la ligne si besoin. */}
            <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
              <FilterSelect type="filieres" label="Filière" all="toutes" value={filters.filiere_id} onChange={(v) => change({ filiere_id: v })} />
              <FilterSelect type="campus" label="Campus" all="tous" value={filters.campus_id} onChange={(v) => change({ campus_id: v })} />
              <ChoiceSelect label="Suite envisagée" all="toutes" value={filters.outcome} onChange={(v) => change({ outcome: v as PassageFilters['outcome'] })} options={OUTCOME_OPTIONS} />
              <button
                type="button"
                aria-pressed={filters.view === 'learners'}
                onClick={() => change({ view: filters.view === 'learners' ? 'passages' : 'learners' })}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition ${filters.view === 'learners' ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'}`}
              >
                {filters.view === 'learners' ? <ListGlyph className="h-4 w-4" /> : <UsersGlyph className="h-4 w-4" />}
                {filters.view === 'learners' ? 'Vue par passage' : 'Vue par apprenant'}
              </button>
              {filtered && (
                <button type="button" onClick={() => change({ ...EMPTY_FILTERS, status: filters.status, view: filters.view })} className="cursor-pointer text-sm font-semibold text-indigo-700 underline underline-offset-2">
                  Effacer les filtres
                </button>
              )}
            </div>
          </div>

          {stale ? <SkeletonRows count={3} /> : <Results data={data} filtered={filtered || filters.status !== ''} listUrl={listUrl} />}

          <p className="text-sm text-slate-500">
            « Compléter » rouvre le même passage, sans en créer un nouveau. Un passage peut être annulé depuis son évaluation pendant le jour de l’événement. Ensuite, la liste reste consultable, sans modification possible.
          </p>
        </>
      )}
    </section>
  )
}

/** Trois compteurs (RG-STAT-01 et 02) ; « à évaluer » mis en avant. */
export function Counters({ counts, learnersLabel = 'apprenants distincts' }: { counts: PassageList['counts']; learnersLabel?: string }) {
  const box = 'rounded-2xl p-4 ring-1'
  return (
    <div className="grid grid-cols-3 gap-3">
      <div className={`${box} bg-white ring-slate-200`}>
        <p className="text-2xl font-bold text-slate-900 sm:text-3xl">{counts.passages}</p>
        <p className="text-sm text-slate-600">passages</p>
      </div>
      <div className={`${box} bg-white ring-slate-200`}>
        <p className="text-2xl font-bold text-slate-900 sm:text-3xl">{counts.learners}</p>
        <p className="text-sm text-slate-600">{learnersLabel}</p>
      </div>
      <div className={`${box} bg-amber-50 ring-amber-200`}>
        <p className="text-2xl font-bold text-amber-800 sm:text-3xl">{counts.to_evaluate}</p>
        <p className="text-sm text-amber-800">à évaluer</p>
      </div>
    </div>
  )
}

export function StatusPill({ status }: { status: 'a_evaluer' | 'evalue' }) {
  return status === 'a_evaluer' ? (
    <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">À évaluer</span>
  ) : (
    <span className="inline-block whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">Évalué</span>
  )
}

/** Bouton d'ouverture d'un passage existant : même taille pour toutes les lignes (aperçu du 07/12). */
function OpenButton({ id, status, canWrite, listUrl, learner }: { id: number; status: 'a_evaluer' | 'evalue'; canWrite: boolean; listUrl: string; learner: string }) {
  const label = passageActionLabel(status, canWrite, true)
  const strong = status === 'a_evaluer' && canWrite
  return (
    <Link
      to={`/entreprise/entretien/${id}`}
      state={{ listUrl }}
      aria-label={`${label} : ${learner}`}
      className={`inline-flex h-10 items-center justify-center rounded-xl px-3 text-sm font-semibold transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 w-full sm:w-36 ${
        strong ? 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700' : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
      }`}
    >
      {label}
    </Link>
  )
}

function Results({ data, filtered, listUrl }: { data: Extract<PassageList, { state: string }>; filtered: boolean; listUrl: string }) {
  if (data.data.length === 0) {
    return (
      <EmptyState icon={<ClipboardGlyph className="h-6 w-6" />} title={filtered ? 'Aucun passage ne correspond à ces critères.' : 'Aucun passage pour l’instant.'}>
        <p className="text-sm text-slate-600">{filtered ? 'Modifiez les filtres ou l’onglet pour en voir davantage.' : 'Un passage apparaît ici dès que vous démarrez un entretien.'}</p>
      </EmptyState>
    )
  }
  return data.view === 'learners' ? <LearnerResults rows={data.data} canWrite={data.can_write} listUrl={listUrl} /> : <PassageResults rows={data.data} canWrite={data.can_write} listUrl={listUrl} />
}

const GRID = 'md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_minmax(0,1.6fr)_minmax(0,0.9fr)_9.5rem] md:items-center md:gap-4'

function PassageResults({ rows, canWrite, listUrl }: { rows: PassageRow[]; canWrite: boolean; listUrl: string }) {
  return (
    <div className="space-y-3 md:space-y-0 md:overflow-hidden md:rounded-2xl md:bg-white md:shadow-sm md:ring-1 md:ring-slate-200">
      <div aria-hidden="true" className={`hidden bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 ${GRID}`}>
        <span>Apprenant</span>
        <span>Filière</span>
        <span>Heure</span>
        <span>Suite envisagée</span>
        <span>Statut</span>
        <span />
      </div>
      <ul aria-label="Passages" className="space-y-3 md:space-y-0 md:divide-y md:divide-slate-200">
        {rows.map((row) => {
          const name = `${row.learner.first_name} ${row.learner.last_name}`
          return (
            <li key={row.id} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 md:rounded-none md:px-5 md:py-4 md:shadow-none md:ring-0 ${GRID}`}>
              <div className="flex min-w-0 items-center gap-3">
                <Avatar id={row.learner.id} first={row.learner.first_name} last={row.learner.last_name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{name}</p>
                  <p className={`text-sm text-slate-500 ${timeKnown(row) ? 'truncate' : 'md:truncate'}`}>
                    <span className="md:hidden">
                      {row.learner.filiere.label} · {startTime(row, hhmm)}
                      {row.outcome ? ` · ${outcomeText(row)}` : ''}
                    </span>
                    <span className="hidden md:inline">
                      {row.learner.campus.label}
                      {row.number > 1 ? ` · ${rankLabel(row.number)}` : ''}
                    </span>
                  </p>
                  <AdminMention value={row.admin_mention} className="mt-1" />
                </div>
                <span className="md:hidden">
                  <StatusPill status={row.status} />
                </span>
              </div>
              <span className="hidden text-slate-700 md:block">{row.learner.filiere.label}</span>
              <span className={`hidden text-slate-700 md:block ${timeKnown(row) ? 'tabular-nums' : 'pr-3 text-xs'}`}>{startTime(row, hhmm)}</span>
              <span className="hidden text-slate-700 md:block">
                {row.outcome ? (
                  <>
                    {row.outcome.label}
                    {row.opportunities.length > 0 && <span className="block text-sm text-slate-500">{row.opportunities.join(' · ')}</span>}
                  </>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </span>
              <span className="hidden md:block">
                <StatusPill status={row.status} />
              </span>
              <div className="mt-3 md:mt-0 md:text-right">
                <OpenButton id={row.id} status={row.status} canWrite={canWrite} listUrl={listUrl} learner={name} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function LearnerResults({ rows, canWrite, listUrl }: { rows: LearnerRow[]; canWrite: boolean; listUrl: string }) {
  return (
    <ul aria-label="Apprenants rencontrés" className="space-y-3">
      {rows.map((row) => {
        const name = `${row.learner.first_name} ${row.learner.last_name}`
        return (
          <li key={row.learner.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar id={row.learner.id} first={row.learner.first_name} last={row.learner.last_name} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{name}</p>
                <p className="text-sm text-slate-500">
                  {row.learner.filiere.label} · {row.learner.campus.label}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm text-slate-700">
              <span className="whitespace-nowrap font-semibold">
                {row.meetings} passage{row.meetings > 1 ? 's' : ''}
              </span>
              <span className="whitespace-nowrap text-slate-500">{timeKnown(row.last) ? `dernier à ${hhmm(row.last.started_at)}` : 'dernier : heure non renseignée'}</span>
              <StatusPill status={row.last.status} />
            </div>
            <OpenButton id={row.last.id} status={row.last.status} canWrite={canWrite} listUrl={listUrl} learner={name} />
          </li>
        )
      })}
    </ul>
  )
}
