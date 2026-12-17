import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import { useMe } from '../auth/queries'
import ExportMenu, { type ExportOption } from '../exports/ExportMenu'
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { AlertGlyph, ArrowLeftGlyph, ListGlyph, ArrowRightGlyph, CalendarGlyph, CheckGlyph, ClipboardGlyph, EmptyState, UsersGlyph, XGlyph } from '../companies/ui'
import { ApiError } from '../lib/api'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'
import MultiSelect, { type Choice } from '../stats/MultiSelect'
import StatsCharts from '../stats/StatsCharts'
import {
  ACCOUNT_LABELS,
  EMPTY_STATE,
  EXPORT_PERMISSIONS,
  OUTCOMES,
  STATS_KEY,
  STATUSES,
  addressFrom,
  average,
  companiesUrl,
  companyUrl,
  exportUrl,
  hasFilters,
  learnerUrl,
  learnersUrl,
  overviewUrl,
  percent,
  plural,
  stateFrom,
  useLearnerOptions,
  useStats,
  useStatsOptions,
  type CompanyDetail,
  type CompanyStats,
  type Counters,
  type FilterPart,
  type IdFilter,
  type LearnerDetail,
  type LearnerStats,
  type LearnerStatsRow,
  type Overview,
  type StatsState,
  type Tab,
} from '../stats/statsApi'

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Vue globale' },
  { value: 'companies', label: 'Par entreprise' },
  { value: 'learners', label: 'Par apprenant' },
]

const toChoices = (list: { id: number; label: string }[] | undefined): Choice[] | undefined => list?.map((o) => ({ value: String(o.id), label: o.label }))

/**
 * Statistiques (STAT-01 à 04 ; maquettes stats-01 à 03 ; plan T-60 v1.3, § 3). Administrateur et CME.
 * Filtres dans l'adresse (RG-FIL-03), recalcul automatique (RG-FIL-02), résumé des filtres renvoyé par le
 * serveur avec CHAQUE réponse (RG-FIL-05) : on ne montre jamais des chiffres sous un autre jeu de filtres.
 */
export default function StatsPage() {
  const [params, setParams] = useSearchParams()
  const state = stateFrom(params)

  const go = (patch: Partial<StatsState>, keepPage = false) => {
    const next = { ...state, ...patch }
    if (!keepPage) next.page = 1
    setParams(new URLSearchParams(addressFrom(next).slice(1)), { replace: true })
  }
  const setIds = (key: IdFilter) => (values: string[]) => go({ [key]: values } as Partial<StatsState>)

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 data-stats-title tabIndex={-1} className="text-2xl font-bold text-slate-900 outline-none sm:text-3xl">
            Statistiques
          </h1>
          <p className="mt-1 text-sm text-slate-600">Les chiffres et l’export utilisent exactement les mêmes filtres.</p>
        </div>
        {hasFilters(state) && (
          <button
            type="button"
            onClick={() => setParams(new URLSearchParams(addressFrom({ ...EMPTY_STATE, tab: state.tab }).slice(1)), { replace: true })}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            <XGlyph className="h-4 w-4" />
            Réinitialiser
          </button>
        )}
      </header>

      <FilterBar state={state} setIds={setIds} go={go} />

      <div className="flex flex-col-reverse gap-3 lg:flex-row lg:items-end lg:justify-between lg:border-b lg:border-slate-200">
      <div role="tablist" aria-label="Vues" className="flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200 [scrollbar-width:none] lg:border-b-0">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={state.tab === tab.value}
            onClick={() => go({ tab: tab.value, sort: '', direction: '', quick: '', learner: null, company: null })}
            className={`-mb-px min-h-11 cursor-pointer whitespace-nowrap border-b-2 px-3 text-sm sm:px-4 font-semibold transition ${
              state.tab === tab.value ? 'border-indigo-600 text-indigo-800' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
        <div className="self-end lg:pb-2">
          <StatsExportMenu state={state} />
        </div>
      </div>

      {state.tab === 'overview' && <OverviewView state={state} go={go} />}
      {state.tab === 'companies' && <CompaniesView state={state} go={go} />}
      {state.tab === 'learners' && <LearnersView state={state} go={go} />}
      {state.tab === 'companies' && state.company !== null && (
        <CompanyPanel id={state.company} state={state} onClose={() => go({ company: null }, true)} onLearner={(id) => go({ tab: 'learners', company: null, learner: id, sort: '', direction: '', quick: '' })} />
      )}
      {state.tab === 'learners' && state.learner !== null && <LearnerPanel id={state.learner} state={state} onClose={() => go({ learner: null }, true)} />}
    </section>
  )
}

// ------------------------------------------------------------------ Export

/** « Exporter » (décision 4) : Excel complet, ou CSV de l'onglet affiché ; option absente si un droit manque. */
function StatsExportMenu({ state }: { state: StatsState }) {
  const me = useMe().data
  const queryClient = useQueryClient()
  const can = (key: keyof typeof EXPORT_PERMISSIONS) => EXPORT_PERMISSIONS[key].every((p) => me?.permissions.includes(p))
  const csvView = state.tab === 'overview' ? 'passages' : state.tab
  const csvHint = { passages: 'Détail des passages', companies: 'Par entreprise', learners: 'Par apprenant' }[csvView]
  const allowed = { xlsx: can('complet'), csv: can(csvView) }
  // Même lecture que la vue affichée (même clé : aucune requête en plus). Tant qu'elle n'a pas de réponse à jour
  // (chargement, relecture, erreur avec ancien résultat), pas d'export (contre-revue du code T-61, constat 1).
  const url = state.tab === 'companies' ? companiesUrl(state) : state.tab === 'learners' ? learnersUrl(state) : overviewUrl(state)
  const view = useStats<{ event_ids: number[] }>(url, allowed.xlsx || allowed.csv)
  // Événement courant affiché, transmis pour refuser un export si le courant a changé depuis (2e contre-revue, constat 2).
  const shown = view.data?.event_ids
  const options: ExportOption[] = []
  if (allowed.xlsx) options.push({ key: 'xlsx', label: 'Excel complet (.xlsx)', hint: 'Tous les onglets, filtres appliqués', format: 'xlsx', path: exportUrl(state, 'xlsx', shown) })
  if (allowed.csv) options.push({ key: 'csv', label: 'CSV de cette vue (.csv)', hint: csvHint, format: 'csv', path: exportUrl(state, 'csv', shown) })
  const unavailable = view.isError ? 'Chiffres non actualisés : réessayez.' : view.isFetching || view.data === undefined ? 'Mise à jour des chiffres…' : undefined
  return (
    <ExportMenu
      options={options}
      unavailable={unavailable}
      // Refus 409 (événement courant changé) : les chiffres affichés sont relus.
      onSettled={(error) => {
        if (error?.status === 409) void queryClient.invalidateQueries({ queryKey: STATS_KEY })
      }}
    />
  )
}

// ------------------------------------------------------------------ Filtres

function FilterBar({ state, setIds, go }: { state: StatsState; setIds: (key: IdFilter) => (values: string[]) => void; go: (patch: Partial<StatsState>) => void }) {
  const options = useStatsOptions()
  const [search, setSearch] = useState('')
  const [learnerOpen, setLearnerOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const active = (['event_ids', 'company_ids', 'learner_ids', 'filiere_ids', 'campus_ids', 'class_ids', 'opportunity_ids'] as const).filter((k) => state[k].length > 0).length
    + (state.outcomes.length > 0 ? 1 : 0) + (state.statuses.length > 0 ? 1 : 0)
  const learners = useLearnerOptions(search, state, learnerOpen || state.learner_ids.length > 0)
  const o = options.data
  const err = options.isError
  const retry = () => void options.refetch()

  const current = o?.events.find((e) => e.current)
  const events = o?.events.map((e) => ({ value: String(e.id), label: e.label, hint: e.current ? 'courant' : e.archived ? 'archivé' : undefined }))

  return (
    <div>
      {/* Téléphone : filtres repliés derrière un bouton ; ordinateur : toujours visibles. */}
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setShown((v) => !v)}
        className="inline-flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 sm:hidden"
      >
        <span>
          Filtres{active > 0 && <span className="ml-2 rounded-full bg-indigo-600 px-2 py-0.5 text-xs text-white">{active}</span>}
        </span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-4 w-4 transition ${shown ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div className={`${shown ? 'mt-3 flex' : 'hidden'} flex-wrap items-center gap-2 sm:mt-0 sm:flex`}>
        <MultiSelect
          label="Événement"
          icon={<CalendarGlyph className="h-4 w-4" />}
          choices={events}
          selected={state.event_ids}
          onChange={setIds('event_ids')}
          none={o ? (current ? `${current.label} (courant)` : 'aucun événement courant') : 'courant'}
          error={err}
          onRetry={retry}
        />
        <MultiSelect label="Entreprise" choices={toChoices(o?.companies)} selected={state.company_ids} onChange={setIds('company_ids')} none="toutes" localSearch error={err} onRetry={retry} />
        <div onFocusCapture={() => setLearnerOpen(true)} onMouseDown={() => setLearnerOpen(true)}>
          <MultiSelect
            label="Apprenant"
            icon={<UsersGlyph className="h-4 w-4" />}
            choices={learnerOpen ? toChoices(learners.data?.data) : []}
            known={toChoices(learners.data?.selected)}
            selected={state.learner_ids}
            onChange={setIds('learner_ids')}
            none="tous"
            search={{ value: search, onChange: setSearch, placeholder: 'Nom ou prénom' }}
            error={learners.isError}
            onRetry={() => void learners.refetch()}
          />
        </div>
        <MultiSelect label="Filière" choices={toChoices(o?.filieres)} selected={state.filiere_ids} onChange={setIds('filiere_ids')} none="toutes" error={err} onRetry={retry} />
        <MultiSelect label="Campus" choices={toChoices(o?.campuses)} selected={state.campus_ids} onChange={setIds('campus_ids')} none="tous" error={err} onRetry={retry} />
        <MultiSelect label="Classe" choices={toChoices(o?.classes)} selected={state.class_ids} onChange={setIds('class_ids')} none="toutes" localSearch error={err} onRetry={retry} />
        <MultiSelect label="Suite envisagée" choices={OUTCOMES.map((x) => ({ value: x.value, label: x.label }))} selected={state.outcomes} onChange={(v) => go({ outcomes: v })} none="toutes" />
        <MultiSelect label="Opportunité" choices={toChoices(o?.opportunities)} selected={state.opportunity_ids} onChange={setIds('opportunity_ids')} none="toutes" error={err} onRetry={retry} />
        <MultiSelect label="Statut du passage" choices={STATUSES.map((x) => ({ value: x.value, label: x.label }))} selected={state.statuses} onChange={(v) => go({ statuses: v })} none="tous" />
      </div>
    </div>
  )
}

/** Résumé des filtres APPLIQUÉS au résultat affiché (renvoyé par le serveur avec ce résultat). */
function FilterSummary({ parts }: { parts: FilterPart[] }) {
  return (
    <p aria-label="Filtres appliqués" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-slate-600">
      <span className="font-semibold text-slate-700">Filtres appliqués :</span>
      {parts.map((p, i) => (
        <span key={p.key}>
          {p.label} = <span className="text-slate-900">{p.values.join(', ')}</span>
          {i < parts.length - 1 ? ' ;' : ''}
        </span>
      ))}
    </p>
  )
}

// ------------------------------------------------------------------ Chargement et erreurs

function Loaded<T extends { filters: FilterPart[] }>({ query, what, children }: { query: UseQueryResult<T>; what: string; children: (data: T) => ReactNode }) {
  if (query.isPending) {
    return (
      <div role="status" aria-label="Chargement…" className="space-y-3">
        <div className="h-5 w-2/3 rounded bg-slate-200 motion-safe:animate-pulse" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
          ))}
        </div>
        <div className="h-56 rounded-2xl bg-slate-200/60 motion-safe:animate-pulse" />
      </div>
    )
  }
  if (query.isError && !query.data) {
    return (
      <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title={`${what} n’ont pas pu être chargées.`} tone="error">
        <p role="alert" className="text-sm text-red-800">
          {query.error instanceof ApiError ? query.error.message : 'Une erreur est survenue.'} Vos filtres sont conservés.
        </p>
        <button type="button" onClick={() => void query.refetch()} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
          Réessayer
        </button>
      </EmptyState>
    )
  }
  const data = query.data as T
  return (
    <div className="space-y-4 motion-safe:animate-fade-in">
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          <span>Actualisation impossible : vous voyez le dernier résultat chargé pour ces filtres.</span>
          <button type="button" onClick={() => void query.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}
      <FilterSummary parts={data.filters} />
      {children(data)}
    </div>
  )
}

// ------------------------------------------------------------------ Vue globale

function Metric({ label, value, hint, tone = 'neutral' }: { label: string; value: string | number; hint?: string; tone?: 'neutral' | 'success' | 'warning' }) {
  const tones = { neutral: 'bg-white ring-slate-200 text-slate-900', success: 'bg-emerald-50 ring-emerald-200 text-emerald-800', warning: 'bg-amber-50 ring-amber-200 text-amber-800' }
  return (
    <div className={`rounded-2xl p-4 shadow-sm ring-1 ${tones[tone]}`}>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

function Card({ title, unit, children }: { title: string; unit?: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <h2 className="mb-4 font-semibold text-slate-900">
        {title} {unit && <span className="text-sm font-normal text-slate-500">({unit})</span>}
      </h2>
      {children}
    </div>
  )
}

function Bars({ rows, max, color = 'bg-indigo-500', suffix }: { rows: { key: string | number; label: string; value: number; muted?: boolean; extra?: string }[]; max: number; color?: string; suffix?: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">Aucune donnée pour ces filtres.</p>
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]">
          <span className={`truncate ${r.muted ? 'text-slate-500' : 'text-slate-700'}`} title={r.label}>
            {r.label}
          </span>
          <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <span className={`block h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${max > 0 ? Math.round((r.value / max) * 100) : 0}%` }} />
          </span>
          <span className="whitespace-nowrap text-right font-semibold tabular-nums text-slate-900">
            {r.value}
            {suffix ? ` ${suffix}` : ''}
            {r.extra && <span className="ml-1 font-normal text-slate-500">{r.extra}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

const OUTCOME_COLORS: Record<string, string> = { retenu: 'bg-emerald-500', a_l_etude: 'bg-amber-400', non_retenu: 'bg-rose-500', none: 'bg-slate-400' }

const DISPLAYS = [
  { value: 'schema', label: 'Schéma' },
  { value: 'charts', label: 'Graphiques' },
] as const

function OverviewView({ state, go }: { state: StatsState; go: (p: Partial<StatsState>, keepPage?: boolean) => void }) {
  const query = useStats<Overview>(overviewUrl(state))
  return (
    <div className="space-y-4">
      {/* Même réponse du serveur, deux présentations (demande du 08/12) ; le choix est gardé dans l'adresse. */}
      <div role="group" aria-label="Affichage" className="flex justify-end">
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
          {DISPLAYS.map((option) => {
            const on = state.display === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                onClick={() => go({ display: option.value }, true)}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition ${on ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {option.value === 'schema' ? <ListGlyph className="h-4 w-4" /> : <ChartGlyph className="h-4 w-4" />}
                {option.label}
              </button>
            )
          })}
        </div>
      </div>
      <Loaded query={query} what="Les statistiques">
        {(d) => <OverviewContent d={d} charts={state.display === 'charts'} />}
      </Loaded>
    </div>
  )
}

function ChartGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <path d="M12 3a9 9 0 1 0 9 9h-9z" />
      <path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
    </svg>
  )
}

function OverviewContent({ d, charts }: { d: Overview; charts: boolean }) {
  const c = d.counters
  if (d.event_ids.length === 0) {
    return (
      <EmptyState icon={<CalendarGlyph className="h-6 w-6" />} title="Aucun événement courant.">
        <p className="text-sm text-slate-600">Choisissez un ou plusieurs événements dans le filtre « Événement ».</p>
      </EmptyState>
    )
  }
  const maxFil = Math.max(0, ...d.by_filiere.map((r) => r.passages))
  const maxCamp = Math.max(0, ...d.by_campus.map((r) => r.passages))
  const maxEvt = Math.max(0, ...d.by_event.map((r) => r.passages))
  const maxTag = Math.max(0, ...d.tags.strengths.map((t) => t.passages), ...d.tags.improvements.map((t) => t.passages))
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Metric label="Passages" value={c.passages} hint="annulés exclus" />
        <Metric label="Apprenants rencontrés" value={c.learners} hint={`sur ${plural(c.enrolled_learners, 'inscrit')}`} />
        <Metric label="Entreprises actives" value={c.companies} hint={`sur ${plural(c.participating_companies, 'participante')}`} />
        <Metric label="Taux d’évaluation" value={percent(c.evaluation_rate)} hint={`${plural(c.evaluated, 'évalué')} · ${c.to_evaluate} à évaluer`} tone={c.to_evaluate > 0 ? 'warning' : 'neutral'} />
        <Metric label="Apprenants intéressants" value={c.interested_learners} hint={`${plural(c.interested_passages, 'passage correspondant', 'passages correspondants')}`} />
        <Metric label="Apprenants retenus" value={c.retained_learners} hint={`${plural(c.retained_passages, 'passage correspondant', 'passages correspondants')}`} tone="success" />
      </div>
      {c.passages === 0 && (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">Aucun passage ne correspond à ces filtres : les répartitions sont vides.</p>
      )}
      {charts ? (
        <StatsCharts d={d} />
      ) : (
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Suite envisagée" unit="en passages">
          <ul className="space-y-3">
            {d.outcomes.map((o) => (
              <li key={o.key} className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]">
                <span className={o.key === 'none' ? 'text-slate-500' : 'text-slate-700'}>{o.label}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <span className={`block h-full rounded-full ${OUTCOME_COLORS[o.key] ?? 'bg-indigo-500'} transition-all duration-500`} style={{ width: `${c.passages > 0 ? Math.round((o.passages / c.passages) * 100) : 0}%` }} />
                </span>
                <span className="text-right font-semibold tabular-nums">{o.passages}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Niveaux par critère" unit="moyenne sur 4">
          <ul className="space-y-3">
            {d.levels.map((l) => (
              <li key={l.key} className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]">
                <span className="truncate text-slate-700" title={l.label}>
                  {l.label}
                </span>
                <span className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100" title={l.distribution.map((x) => `${x.level} : ${x.passages}`).join(' · ')}>
                  {l.count > 0 &&
                    l.distribution.map((x) => (
                      <span key={x.level} className={['bg-rose-400', 'bg-amber-400', 'bg-sky-500', 'bg-emerald-500'][x.level - 1]} style={{ width: `${(x.passages / l.count) * 100}%` }} />
                    ))}
                </span>
                <span className="whitespace-nowrap text-right tabular-nums">
                  <span className={`font-semibold ${l.average === null ? 'text-slate-400' : ''}`}>{average(l.average)}</span>
                  <span className="ml-1 text-xs text-slate-500">· {plural(l.count, 'valeur')}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
            {['Niveau 1', 'Niveau 2', 'Niveau 3', 'Niveau 4'].map((label, i) => (
              <span key={label} className="inline-flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${['bg-rose-400', 'bg-amber-400', 'bg-sky-500', 'bg-emerald-500'][i]}`} />
                {label}
              </span>
            ))}
          </p>
        </Card>
        <Card title="Opportunités" unit="en passages ; une opportunité au plus par passage">
          <Bars rows={d.opportunities.map((o) => ({ key: o.id, label: o.label, value: o.passages }))} max={c.passages} color="bg-sky-500" />
        </Card>
        <Card title="Les plus cités" unit="5 premiers, en passages">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">Points forts</p>
          <Bars rows={d.tags.strengths.map((t) => ({ key: t.id, label: t.label, value: t.passages }))} max={maxTag} color="bg-emerald-500" />
          <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-amber-700">Points à améliorer</p>
          <Bars rows={d.tags.improvements.map((t) => ({ key: t.id, label: t.label, value: t.passages }))} max={maxTag} color="bg-amber-400" />
        </Card>
        <Card title="Par filière" unit="passages · apprenants">
          <Bars rows={d.by_filiere.map((r) => ({ key: r.id, label: r.label, value: r.passages, extra: `· ${r.learners}` }))} max={maxFil} />
        </Card>
        <Card title="Par campus" unit="passages · apprenants">
          <Bars rows={d.by_campus.map((r) => ({ key: r.id, label: r.label, value: r.passages, extra: `· ${r.learners}` }))} max={maxCamp} />
        </Card>
        {d.by_event.length > 1 || d.event_ids.length > 1 ? (
          <Card title="Par événement" unit="passages">
            <Bars rows={d.by_event.map((r) => ({ key: r.id, label: r.label, value: r.passages }))} max={maxEvt} color="bg-violet-500" />
          </Card>
        ) : null}
        <Card title="Classements" unit="10 premiers, en passages">
          <div className="grid gap-4 sm:grid-cols-2">
            <Ranking title="Entreprises" rows={d.top_companies.map((r) => ({ id: r.id, label: r.name, value: r.passages }))} />
            <Ranking title="Apprenants" rows={d.top_learners.map((r) => ({ id: r.id, label: `${r.first_name} ${r.last_name}`, value: r.passages }))} />
          </div>
        </Card>
      </div>
      )}
    </>
  )
}

function Ranking({ title, rows }: { title: string; rows: { id: number; label: string; value: number }[] }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">—</p>
      ) : (
        <ol className="space-y-1.5 text-sm">
          {rows.map((r, i) => (
            <li key={r.id} className="flex items-center gap-2">
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i < 3 ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-slate-800">{r.label}</span>
              <span className="font-semibold tabular-nums">{r.value}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Tri commun

function SortHeader({ label, column, state, go, defaultDirection, align = 'right', hideOnMobile = false }: { label: string; column: string; state: StatsState; go: (p: Partial<StatsState>, keepPage?: boolean) => void; defaultDirection: 'asc' | 'desc'; align?: 'left' | 'right'; hideOnMobile?: boolean }) {
  const active = state.sort === column
  const direction = active ? state.direction || defaultDirection : null
  const next = active ? (direction === 'asc' ? 'desc' : 'asc') : defaultDirection
  return (
    <th scope="col" aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'} className={`px-3 py-3 font-semibold ${align === 'right' ? 'text-right' : 'text-left'} ${hideOnMobile ? 'hidden sm:table-cell' : ''}`}>
      <button type="button" onClick={() => go({ sort: column, direction: next })} className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap hover:text-slate-900 ${active ? 'text-indigo-800' : ''}`}>
        {label}
        <span aria-hidden="true" className="text-[10px]">
          {direction === 'asc' ? '▲' : direction === 'desc' ? '▼' : '↕'}
        </span>
      </button>
    </th>
  )
}

// ------------------------------------------------------------------ Par entreprise

const COMPANY_COLUMNS = [
  ['passages', 'Passages'],
  ['retained', 'Retenu'],
  ['considering', 'À l’étude'],
  ['rejected', 'Non retenu'],
  ['no_outcome', 'Non renseignée'],
  ['to_evaluate', 'À évaluer'],
  ['learners', 'Apprenants'],
  ['retained_learners', 'Retenus'],
  ['interested_learners', 'Intéressants'],
] as const

function CompaniesView({ state, go }: { state: StatsState; go: (p: Partial<StatsState>) => void }) {
  const query = useStats<CompanyStats>(companiesUrl(state))
  return (
    <Loaded query={query} what="Les statistiques par entreprise">
      {(d) =>
        d.rows.length === 0 ? (
          <EmptyState icon={<ClipboardGlyph className="h-6 w-6" />} title="Aucune entreprise ne correspond à ces filtres." />
        ) : (
          <>
            <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <SortHeader label="Entreprise" column="name" state={{ ...state, sort: d.sort, direction: d.direction }} go={go} defaultDirection="asc" align="left" />
                    {COMPANY_COLUMNS.map(([key, label]) => (
                      <SortHeader key={key} label={label} column={key} state={{ ...state, sort: d.sort, direction: d.direction }} go={go} defaultDirection="desc" />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.rows.map((row) => (
                    <tr key={row.id} className={state.company === String(row.id) ? 'bg-indigo-50/70' : 'hover:bg-slate-50/70'}>
                      <th scope="row" className="sticky left-0 bg-white px-3 py-3 text-left font-semibold text-slate-900">
                        <button type="button" onClick={() => go({ company: String(row.id) })} className="cursor-pointer text-left hover:text-indigo-700 hover:underline">
                          {row.name}
                        </button>
                      </th>
                      {COMPANY_COLUMNS.map(([key]) => (
                        <td key={key} className={`px-3 py-3 text-right tabular-nums ${row[key] === 0 ? 'text-slate-400' : key === 'to_evaluate' ? 'font-semibold text-amber-700' : 'text-slate-800'}`}>
                          {row[key]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                    <th scope="row" className="sticky left-0 bg-slate-50 px-3 py-3 text-left">
                      Total
                    </th>
                    {COMPANY_COLUMNS.map(([key]) => (
                      <td key={key} className="px-3 py-3 text-right tabular-nums">
                        {(d.total as Counters)[key]}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="text-sm text-slate-500">
              « Apprenants », « Retenus » et « Intéressants » comptent des apprenants distincts : le total n’est pas la somme des lignes. Les autres colonnes comptent des passages.
            </p>
          </>
        )
      }
    </Loaded>
  )
}

// ------------------------------------------------------------------ Par apprenant

function AccountBadge({ account }: { account: LearnerStatsRow['account'] }) {
  if (account === 'actif') return null
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${account === 'supprime' ? 'bg-red-50 text-red-800 ring-1 ring-red-200' : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'}`}>
      {ACCOUNT_LABELS[account]}
    </span>
  )
}

const QUICKS = [
  { value: '', label: 'Tous', count: 'all' },
  { value: 'sans_passage', label: 'Sans passage correspondant', count: 'sans_passage' },
  { value: 'retenus', label: 'Retenus au moins une fois', count: 'retenus' },
] as const

function LearnersView({ state, go }: { state: StatsState; go: (p: Partial<StatsState>, keepPage?: boolean) => void }) {
  const query = useStats<LearnerStats>(learnersUrl(state))
  return (
    <Loaded query={query} what="Les statistiques par apprenant">
      {(d) => {
        const sortState = { ...state, sort: d.sort, direction: d.direction }
        const first = (d.page - 1) * d.per_page + 1
        return (
          <>
            <div role="group" aria-label="Raccourcis" className="flex flex-wrap gap-2">
              {QUICKS.map((q) => {
                const on = (d.quick ?? '') === q.value
                return (
                  <button
                    key={q.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => go({ quick: q.value, learner: null })}
                    className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition ${on ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:ring-slate-400'}`}
                  >
                    {q.label}
                    <span className={`rounded-full px-2 text-xs ${on ? 'bg-white/20' : 'bg-slate-100'}`}>{d.quick_counts[q.count]}</span>
                  </button>
                )
              })}
            </div>
            {d.data.length === 0 ? (
              <EmptyState icon={<UsersGlyph className="h-6 w-6" />} title="Aucun apprenant ne correspond à ces filtres." />
            ) : (
              <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
                <table className="w-full text-sm sm:min-w-[40rem]">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <SortHeader label="Apprenant" column="name" state={sortState} go={go} defaultDirection="asc" align="left" />
                      <SortHeader label="Passages" column="passages" state={sortState} go={go} defaultDirection="desc" />
                      <SortHeader hideOnMobile label="Entreprises" column="companies" state={sortState} go={go} defaultDirection="desc" />
                      <SortHeader hideOnMobile label="Retenu par" column="retained_by" state={sortState} go={go} defaultDirection="desc" />
                      <SortHeader hideOnMobile label="CV" column="cv" state={sortState} go={go} defaultDirection="desc" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {d.data.map((row) => (
                      <tr key={row.id} className={state.learner === String(row.id) ? 'bg-indigo-50/70' : 'hover:bg-slate-50/70'}>
                        <th scope="row" className="px-3 py-2.5 text-left font-normal">
                          <button type="button" onClick={() => go({ learner: String(row.id) }, true)} className="group cursor-pointer text-left">
                            <span className="font-semibold text-slate-900 group-hover:text-indigo-700 group-hover:underline">
                              {row.first_name} {row.last_name}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                              {row.filiere} · {row.campus}
                              <AccountBadge account={row.account} />
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-600 sm:hidden">
                              {plural(row.companies, 'entreprise')}
                              {row.retained_by > 0 ? ` · retenu par ${row.retained_by}` : ''}
                              {row.has_cv ? ' · CV' : ''}
                            </span>
                          </button>
                        </th>
                        <td className={`px-3 py-2.5 text-right tabular-nums ${row.passages === 0 ? 'text-slate-400' : 'font-semibold'}`}>{row.passages}</td>
                        <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${row.companies === 0 ? 'text-slate-400' : ''}`}>{row.companies}</td>
                        <td className={`hidden px-3 py-2.5 text-right tabular-nums sm:table-cell ${row.retained_by === 0 ? 'text-slate-400' : 'font-semibold text-emerald-700'}`}>
                          {row.retained_by === 0 ? '0' : plural(row.retained_by, 'entreprise')}
                        </td>
                        <td className="hidden px-3 py-2.5 text-right sm:table-cell">
                          {row.has_cv ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckGlyph className="h-4 w-4" />
                              <span className="sr-only">CV disponible</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
              <span>{d.total === 0 ? '0 apprenant' : `${first}–${first + d.data.length - 1} sur ${d.total}`}</span>
              {d.last_page > 1 && (
                <span className="flex items-center gap-2">
                  <button type="button" disabled={d.page <= 1} onClick={() => go({ page: d.page - 1, learner: null }, true)} className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold disabled:cursor-default disabled:opacity-40">
                    <ArrowLeftGlyph className="h-4 w-4" />
                    Précédente
                  </button>
                  <span>
                    Page {d.page} / {d.last_page}
                  </span>
                  <button type="button" disabled={d.page >= d.last_page} onClick={() => go({ page: d.page + 1, learner: null }, true)} className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold disabled:cursor-default disabled:opacity-40">
                    Suivante
                    <ArrowRightGlyph className="h-4 w-4" />
                  </button>
                </span>
              )}
            </nav>
          </>
        )
      }}
    </Loaded>
  )
}

// ------------------------------------------------------------------ Volet de détail (STAT-03)

const dateTime = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const OUTCOME_PILL: Record<string, string> = { retenu: 'bg-emerald-100 text-emerald-800', a_l_etude: 'bg-amber-100 text-amber-800', non_retenu: 'bg-rose-100 text-rose-800' }

/**
 * Cadre commun des volets de détail (apprenant, entreprise) : à droite sur ordinateur, plein écran sur
 * téléphone ; Échap et clic à côté ferment ; chargement, erreur (404 : hors sélection) et Réessayer.
 */
function Drawer<T>({ label, query, notFound, header, onClose, children }: { label: string; query: UseQueryResult<T>; notFound: string; header: (d: T) => ReactNode; onClose: () => void; children: (d: T) => ReactNode }) {
  const closeRef = useRef(onClose)
  const box = useRef<HTMLDivElement>(null)
  // Bouton qui a ouvert le volet : le focus y revient à la fermeture (revue du code T-60, constat 2).
  const [returnTo] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const host = box.current
    // Fenêtre modale : le reste de la page devient inactif tant que le volet est ouvert.
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    const layer = pushLayer('volet-statistiques')
    const escape = onLayerEscape(layer, () => closeRef.current())
    document.addEventListener('keydown', escape)
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      others.forEach((el) => {
        el.inert = false
      })
      // Déclencheur disparu (passage du volet entreprise à la fiche d'un apprenant) : titre de la page.
      if (returnTo?.isConnected) returnTo.focus()
      else document.querySelector<HTMLElement>('[data-stats-title]')?.focus()
    }
  }, [returnTo])

  /** Tab et Maj+Tab restent dans le volet. */
  const trapTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  // Relecture en échec alors qu'un détail est déjà chargé (revue du code T-60, constat 1) : sur 404, l'ancien
  // détail est retiré (hors sélection) ; sur une autre erreur, il reste affiché, signalé comme ancien.
  const missing = query.error instanceof ApiError && query.error.status === 404
  const d = missing ? undefined : query.data
  const stale = query.isError && d !== undefined

  return createPortal(
    <div ref={box} className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 motion-safe:animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={label} onKeyDown={trapTab} className="flex h-full w-full flex-col bg-slate-50 shadow-2xl sm:max-w-md motion-safe:animate-pop-in">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="min-w-0">{d ? header(d) : <p className="text-lg font-bold text-slate-900">{label}</p>}</div>
          <button type="button" data-autofocus aria-label="Fermer" onClick={onClose} className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200">
            <XGlyph className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {query.isPending && (
            <div role="status" aria-label="Chargement…" className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 rounded-xl bg-slate-200/70 motion-safe:animate-pulse" />
              ))}
            </div>
          )}
          {stale && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <AlertGlyph className="h-4 w-4 shrink-0" />
              <span>Actualisation impossible : vous voyez le dernier détail chargé, qui peut avoir changé.</span>
              <button type="button" onClick={() => void query.refetch()} className="cursor-pointer font-semibold underline">
                Réessayer
              </button>
            </div>
          )}
          {query.isError && !d && (
            <div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">
              <p>{missing ? notFound : query.error instanceof ApiError ? query.error.message : 'Le détail n’a pas pu être chargé.'}</p>
              {!missing && (
                <button type="button" onClick={() => void query.refetch()} className="min-h-9 cursor-pointer rounded-lg bg-indigo-600 px-4 font-semibold text-white">
                  Réessayer
                </button>
              )}
            </div>
          )}
          {d && children(d)}
        </div>
      </aside>
    </div>,
    document.body,
  )
}

function LearnerPanel({ id, state, onClose }: { id: string; state: StatsState; onClose: () => void }) {
  const query = useStats<LearnerDetail>(learnerUrl(id, state))
  return (
    <Drawer
      label="Détail de l’apprenant"
      query={query}
      notFound="Cet apprenant ne fait pas partie de la sélection actuelle."
      onClose={onClose}
      header={(d) => (
        <>
          <p className="truncate text-lg font-bold text-slate-900">
            {d.learner.first_name} {d.learner.last_name}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
            {d.learner.filiere} · {d.learner.campus} · {d.learner.has_cv ? 'CV disponible' : 'pas de CV'}
            <AccountBadge account={d.learner.account} />
          </p>
        </>
      )}
    >
      {(d) => (
        <>
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Entreprises rencontrées</h3>
            {d.companies.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun passage correspondant aux filtres.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {d.companies.map((c) => (
                  <span key={c.id} className="rounded-full bg-white px-3 py-1 text-sm text-slate-800 ring-1 ring-slate-200">
                    {c.name} <span className="font-semibold">× {c.passages}</span>
                  </span>
                ))}
              </div>
            )}
          </section>
          {d.passages.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{plural(d.passages.length, 'passage')}</h3>
              <ol className="space-y-3">
                {d.passages.map((p) => {
                  const levels = p.levels.filter((l) => l.value !== null)
                  return (
                    <li key={p.id} className="rounded-xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-slate-900">{p.company.name}</p>
                        <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${p.outcome ? OUTCOME_PILL[p.outcome] : 'bg-slate-100 text-slate-600'}`}>{p.outcome_label}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {p.event.name} · {dateTime.format(new Date(p.started_at))} ·{' '}
                        <span className={p.status === 'a_evaluer' ? 'font-semibold text-amber-700' : ''}>{p.status === 'a_evaluer' ? 'À évaluer' : 'Évalué'}</span>
                      </p>
                      {p.opportunities.length > 0 && <p className="mt-2 text-slate-700">{p.opportunities.join(' · ')}</p>}
                      {levels.length > 0 && (
                        <ul className="mt-2 space-y-0.5 text-slate-700">
                          {levels.map((l) => (
                            <li key={l.key}>
                              {l.label} : <span className="font-semibold">{l.value}</span> – {l.value_label}
                            </li>
                          ))}
                        </ul>
                      )}
                      {(p.strengths.length > 0 || p.improvements.length > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {p.strengths.map((t) => (
                            <span key={`f-${t}`} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800 ring-1 ring-emerald-200">
                              {t}
                            </span>
                          ))}
                          {p.improvements.map((t) => (
                            <span key={`a-${t}`} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 ring-1 ring-amber-200">
                              À améliorer : {t}
                            </span>
                          ))}
                        </div>
                      )}
                      {p.comment && <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-2 italic text-slate-700">« {p.comment} »</p>}
                      {p.followup_requested && <p className="mt-2 text-xs font-semibold text-indigo-700">Entretien complémentaire souhaité</p>}
                    </li>
                  )
                })}
              </ol>
            </section>
          )}
          {d.events_without_passage.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Inscrit sans passage correspondant</h3>
              <ul className="space-y-1 text-sm text-slate-700">
                {d.events_without_passage.map((e) => (
                  <li key={e.id}>{e.name}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Drawer>
  )
}

/** Volet d'une entreprise (demande du 07/12) : apprenants rencontrés et passages correspondant aux filtres. */
function CompanyPanel({ id, state, onClose, onLearner }: { id: string; state: StatsState; onClose: () => void; onLearner: (id: string) => void }) {
  const query = useStats<CompanyDetail>(companyUrl(id, state))
  return (
    <Drawer
      label="Détail de l’entreprise"
      query={query}
      notFound="Cette entreprise ne fait pas partie de la sélection actuelle."
      onClose={onClose}
      header={(d) => (
        <>
          <p className="truncate text-lg font-bold text-slate-900">{d.company.name}</p>
          <p className="mt-0.5 text-sm text-slate-500">
            {plural(d.passages, 'passage')} · {plural(d.learners.length, 'apprenant rencontré', 'apprenants rencontrés')}
          </p>
        </>
      )}
    >
      {(d) =>
        d.learners.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun apprenant rencontré pour ces filtres.</p>
        ) : (
          <ul aria-label="Apprenants rencontrés" className="space-y-3">
            {d.learners.map((l) => (
              <li key={l.id} className="rounded-xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => onLearner(String(l.id))} className="group min-w-0 cursor-pointer text-left">
                    <span className="block truncate font-semibold text-slate-900 group-hover:text-indigo-700 group-hover:underline">
                      {l.first_name} {l.last_name}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      {l.filiere} · {l.campus}
                      <AccountBadge account={l.account} />
                    </span>
                  </button>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">× {l.passages.length}</span>
                </div>
                <ul className="mt-2 space-y-1.5">
                  {l.passages.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        {p.event} · {dateTime.format(new Date(p.started_at))} ·{' '}
                        <span className={p.status === 'a_evaluer' ? 'font-semibold text-amber-700' : ''}>{p.status === 'a_evaluer' ? 'À évaluer' : 'Évalué'}</span>
                      </span>
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-bold ${p.outcome ? OUTCOME_PILL[p.outcome] : 'bg-slate-100 text-slate-600'}`}>{p.outcome_label}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )
      }
    </Drawer>
  )
}
