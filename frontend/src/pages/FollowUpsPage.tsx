import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useMe } from '../auth/queries'
import { AlertGlyph, CalendarGlyph, CheckGlyph, EmptyState, PencilGlyph, PlusGlyph, XGlyph } from '../companies/ui'
import ExportMenu, { type ExportOption } from '../exports/ExportMenu'
import {
  COMMENT_MAX,
  DAY_CHOICES,
  EMPTY_STATE,
  FOLLOW_UPS_KEY,
  STATUSES,
  YES_NO,
  addComment,
  addressFrom,
  changeStatus,
  dateTime,
  day,
  deleteComment,
  exportUrl,
  hasFilters,
  shortDateTime,
  stateFrom,
  updateComment,
  useFollowUpDetail,
  useFollowUpOptions,
  useFollowUps,
  type BannerItem,
  type Comment,
  type Counters,
  type FilterPart,
  type FollowUpDetailResponse,
  type FollowUpList,
  type FollowUpRow,
  type FollowUpState,
  type IdFilter,
  type Sort,
  type StatusValue,
} from '../followups/api'
import AdminMention from '../lib/AdminMention'
import { ApiError, currentSessionEpoch, isStaleSession } from '../lib/api'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import { useEditingFlag } from '../lib/editing'
import UpdatedAt from '../lib/UpdatedAt'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'
import { startDateTime } from '../lib/passageTime'
import { recruiterContacts, recruiterJob, recruiterName } from '../lib/recruiter'
import MultiSelect, { type Choice } from '../stats/MultiSelect'

const MANAGE = 'follow_up.manage'
const EXPORT_PERMISSIONS = ['exports.create', 'follow_up.view']
/** Régularisation (T-43) : rôle ET permission de CHAQUE action, comme le serveur (l'entreprise a aussi `passages.create`). */
function useCanCorrect(permission: 'passages.create' | 'evaluations.update'): boolean {
  const me = useMe().data
  return me?.role === 'administrateur' && me.permissions.includes(permission)
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const toChoices = (list: { id: number; label: string }[] | undefined): Choice[] | undefined => list?.map((o) => ({ value: String(o.id), label: o.label }))
const errorText = (e: unknown, fallback: string) => {
  if (!(e instanceof ApiError)) return fallback
  const first = Object.values(e.errors)[0]?.[0]
  return first ?? e.message
}

const STATUS_TONES: Record<StatusValue, string> = {
  en_cours: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  concluant: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  abandonne: 'bg-slate-100 text-slate-700 ring-slate-200',
}

function StatusPill({ status }: { status: FollowUpRow['status'] }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STATUS_TONES[status.value]}`}>{status.label}</span>
}

/**
 * Suivi des passages (T-44 ; maquette V3, Figure 7 ; plan v1.2, § 3). Administrateur et CME : statut et
 * commentaires ; Direction : lecture seule. Filtres dans l'adresse, recalcul immédiat, résumé des filtres
 * renvoyé par le serveur avec la liste ; détail d'un passage dans une fenêtre (choix de l'utilisateur, 15/12).
 */
export default function FollowUpsPage() {
  const [params, setParams] = useSearchParams()
  const state = stateFrom(params)
  const list = useFollowUps(state)
  const canAdd = useCanCorrect('passages.create')
  // Actualisation automatique de la LISTE seulement (plan T-62 v1.3, décision 10) : la fiche ouverte n'est
  // jamais relue automatiquement ; aucune relecture pendant une saisie déclarée ou un champ actif.
  useAutoRefresh({ enabled: true, refresh: async () => outcomeOf([await list.refetch({ cancelRefetch: false })]) })

  const go = (patch: Partial<FollowUpState>, keepPage = false) => {
    const next = { ...state, ...patch }
    if (!keepPage) next.page = 1
    setParams(new URLSearchParams(addressFrom(next).slice(1)), { replace: true })
  }
  const listed = state.passage === null || !list.data ? undefined : list.data.data.some((r) => String(r.id) === state.passage)

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 data-followups-title tabIndex={-1} className="text-2xl font-bold text-slate-900 outline-none sm:text-3xl">
            Suivi des passages
          </h1>
          <p className="mt-1 text-sm text-slate-600">Choix du jour J, entretien complémentaire et suivi de l’équipe CME. La liste et l’export utilisent les mêmes filtres.</p>
          <p className="mt-1">
            <UpdatedAt at={list.dataUpdatedAt} />
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {hasFilters(state) && (
            <button
              type="button"
              onClick={() => setParams(new URLSearchParams(addressFrom({ ...EMPTY_STATE, sort: state.sort, direction: state.direction }).slice(1)), { replace: true })}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <XGlyph className="h-4 w-4" />
              Réinitialiser
            </button>
          )}
          <FollowUpExport state={state} list={list} />
          {canAdd && (
            <Link to="/suivi-passages/nouveau" state={{ followUps: `/suivi-passages${addressFrom({ ...state, passage: null })}` }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">
              <PlusGlyph className="h-4 w-4" />
              Ajouter un passage
            </Link>
          )}
        </div>
      </header>

      <FilterBar state={state} go={go} />

      <Loaded query={list}>{(data) => <Results data={data} state={state} go={go} />}</Loaded>

      {state.passage !== null && <PassageDialog id={state.passage} listed={listed} listFetching={list.isFetching} onClose={() => go({ passage: null }, true)} />}
    </section>
  )
}

// ------------------------------------------------------------------ Export

function FollowUpExport({ state, list }: { state: FollowUpState; list: UseQueryResult<FollowUpList> }) {
  const me = useMe().data
  const queryClient = useQueryClient()
  if (!EXPORT_PERMISSIONS.every((p) => me?.permissions.includes(p))) return null
  const shown = list.data?.event_ids
  const options: ExportOption[] = [
    { key: 'xlsx', label: 'Excel (.xlsx)', hint: 'Indicateurs, suivi et commentaires', format: 'xlsx', path: exportUrl(state, 'xlsx', shown) },
    { key: 'csv', label: 'CSV (.csv)', hint: 'Une ligne par passage', format: 'csv', path: exportUrl(state, 'csv', shown) },
  ]
  // Le fichier doit correspondre à la liste affichée : pas d'export tant qu'elle n'est pas à jour (règle de T-61).
  const unavailable = list.isError ? 'Liste non actualisée : réessayez.' : list.isFetching || list.data === undefined ? 'Mise à jour de la liste…' : undefined
  return (
    <ExportMenu
      options={options}
      unavailable={unavailable}
      onSettled={(error) => {
        if (error?.status === 409) void queryClient.invalidateQueries({ queryKey: FOLLOW_UPS_KEY })
      }}
    />
  )
}

// ------------------------------------------------------------------ Filtres

function FilterBar({ state, go }: { state: FollowUpState; go: (patch: Partial<FollowUpState>) => void }) {
  const options = useFollowUpOptions()
  const [shown, setShown] = useState(false)
  const o = options.data
  const err = options.isError
  const retry = () => void options.refetch()
  const setIds = (key: IdFilter) => (values: string[]) => go({ [key]: values } as Partial<FollowUpState>)
  /** Oui / Non : un seul choix (le dernier coché). */
  const single = (current: string) => (values: string[]) => (values.filter((v) => v !== current)[0] ?? '') as '' | 'oui' | 'non'
  const active = (['event_ids', 'opportunity_type_ids', 'company_ids', 'filiere_ids', 'campus_ids', 'statuses', 'day_choices'] as const).filter((k) => state[k].length > 0).length
    + (state.followup ? 1 : 0) + (state.with_comments ? 1 : 0)
  const current = o?.events.find((e) => e.current)
  const events = o?.events.map((e) => ({ value: String(e.id), label: e.label, hint: e.current ? 'courant' : undefined }))

  return (
    <div>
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
        <MultiSelect label="Statut de suivi" choices={STATUSES.map((s) => ({ value: s.value, label: s.label }))} selected={state.statuses} onChange={(v) => go({ statuses: v })} none="tous" />
        <MultiSelect label="Choix du jour J" choices={DAY_CHOICES.map((c) => ({ value: c.value, label: c.label }))} selected={state.day_choices} onChange={(v) => go({ day_choices: v })} none="tous" />
        <MultiSelect
          label="Entretien complémentaire"
          choices={YES_NO.map((c) => ({ value: c.value, label: c.value === 'oui' ? 'Demandé' : 'Non demandé' }))}
          selected={state.followup ? [state.followup] : []}
          onChange={(v) => go({ followup: single(state.followup)(v) })}
          none="tous"
        />
        <MultiSelect label="Type final" choices={toChoices(o?.opportunity_types)} selected={state.opportunity_type_ids} onChange={setIds('opportunity_type_ids')} none="tous" error={err} onRetry={retry} />
        <MultiSelect label="Entreprise" choices={toChoices(o?.companies)} selected={state.company_ids} onChange={setIds('company_ids')} none="toutes" localSearch error={err} onRetry={retry} />
        <MultiSelect label="Filière" choices={toChoices(o?.filieres)} selected={state.filiere_ids} onChange={setIds('filiere_ids')} none="toutes" error={err} onRetry={retry} />
        <MultiSelect label="Campus" choices={toChoices(o?.campuses)} selected={state.campus_ids} onChange={setIds('campus_ids')} none="tous" error={err} onRetry={retry} />
        <MultiSelect
          label="Commentaires"
          choices={YES_NO.map((c) => ({ value: c.value, label: c.value === 'oui' ? 'Avec commentaires' : 'Sans commentaire' }))}
          selected={state.with_comments ? [state.with_comments] : []}
          onChange={(v) => go({ with_comments: single(state.with_comments)(v) })}
          none="tous"
        />
      </div>
    </div>
  )
}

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

function Loaded({ query, children }: { query: UseQueryResult<FollowUpList>; children: (data: FollowUpList) => ReactNode }) {
  if (query.isPending) {
    return (
      <div role="status" aria-label="Chargement…" className="space-y-3">
        <div className="h-5 w-2/3 rounded bg-slate-200 motion-safe:animate-pulse" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-slate-200/60 motion-safe:animate-pulse" />
      </div>
    )
  }
  if (query.isError && !query.data) {
    return (
      <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Le suivi n’a pas pu être chargé." tone="error">
        <p role="alert" className="text-sm text-red-800">
          {errorText(query.error, 'Une erreur est survenue.')} Vos filtres sont conservés.
        </p>
        <button type="button" onClick={() => void query.refetch()} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
          Réessayer
        </button>
      </EmptyState>
    )
  }
  const data = query.data as FollowUpList
  return (
    <div className="space-y-4 motion-safe:animate-fade-in">
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          <span>Actualisation impossible : vous voyez la dernière liste chargée pour ces filtres. Nouvel essai automatique à la prochaine actualisation.</span>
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

// ------------------------------------------------------------------ Compteurs, bandeau, liste

function Metric({ label, value, hint, tone = 'neutral' }: { label: string; value: number; hint?: string; tone?: 'neutral' | 'success' | 'accent' }) {
  const tones = { neutral: 'bg-white ring-slate-200 text-slate-900', success: 'bg-emerald-50 ring-emerald-200 text-emerald-800', accent: 'bg-indigo-50 ring-indigo-200 text-indigo-900' }
  return (
    <div className={`rounded-2xl p-4 shadow-sm ring-1 ${tones[tone]}`}>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

function CountersRow({ c }: { c: Counters }) {
  return (
    <div aria-label="Compteurs" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Metric label="Passages" value={c.passages} hint={`dont ${c.cancelled} annulé${c.cancelled > 1 ? 's' : ''}`} />
      <Metric label="En cours" value={c.in_progress} tone="accent" />
      <Metric label="Concluants" value={c.successful} tone="success" />
      <Metric label="Abandonnés" value={c.abandoned} />
      <Metric label="Entretiens complémentaires demandés" value={c.followups} />
    </div>
  )
}

function Banner({ items }: { items: BannerItem[] }) {
  if (items.length === 0) return null
  return (
    <div aria-label="Rappels de suivi" className="space-y-2">
      {items.map((b) => (
        <p key={b.event_id} className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          <span>
            <span className="font-semibold">Rappel J+{b.milestone}</span> · {b.open_count} suivi{b.open_count > 1 ? 's sont' : ' est'} encore « En cours » ({b.event}).
          </span>
        </p>
      ))}
    </div>
  )
}

function SortHeader({ label, column, state, go, className = '' }: { label: string; column: Sort; state: FollowUpState; go: (p: Partial<FollowUpState>) => void; className?: string }) {
  const defaultDirection = column === 'date' ? 'desc' : 'asc'
  const active = (state.sort || 'date') === column
  const direction = active ? state.direction || defaultDirection : null
  const next = active ? (direction === 'asc' ? 'desc' : 'asc') : defaultDirection
  return (
    <th scope="col" aria-sort={direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'} className={`px-3 py-3 text-left font-semibold ${className}`}>
      <button type="button" onClick={() => go({ sort: column, direction: next })} className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap hover:text-slate-900 ${active ? 'text-indigo-800' : ''}`}>
        {label}
        <span aria-hidden="true" className="text-[10px]">
          {direction === 'asc' ? '▲' : direction === 'desc' ? '▼' : '↕'}
        </span>
      </button>
    </th>
  )
}

function FollowupCell({ row }: { row: FollowUpRow }) {
  if (!row.followup.requested) return <span className="text-slate-500">Non</span>
  return (
    <span>
      Oui
      <span className="block text-xs text-slate-500">{row.followup.recruiter ? recruiterName(row.followup.recruiter) : 'Recruteur non précisé'}</span>
    </span>
  )
}

function CommentsCell({ row }: { row: FollowUpRow }) {
  const last = row.comments.last
  if (!last) return <span className="text-slate-500">Aucun</span>
  return (
    <span className="block min-w-0">
      <span className="font-semibold text-slate-900">{row.comments.count}</span> · <span className="text-slate-700">« {last.excerpt} »</span>
      <span className="block text-xs text-slate-500">
        {day(last.created_at)} · {last.author}
      </span>
    </span>
  )
}

const learnerName = (row: FollowUpRow) => `${row.learner.first_name} ${row.learner.last_name}`

function Results({ data, state, go }: { data: FollowUpList; state: FollowUpState; go: (p: Partial<FollowUpState>, keepPage?: boolean) => void }) {
  const open = (row: FollowUpRow) => go({ passage: String(row.id) }, true)
  return (
    <>
      <CountersRow c={data.counters} />
      <Banner items={data.banner} />
      {data.data.length === 0 ? (
        <EmptyState icon={<CheckGlyph className="h-6 w-6" />} title="Aucun passage pour ces filtres." />
      ) : (
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          {/* Ordinateur : tableau. */}
          <table className="hidden w-full table-fixed text-sm md:table">
            <caption className="sr-only">Passages suivis</caption>
            <colgroup>
              <col className="w-[19%]" />
              <col className="w-[15%]" />
              <col className="w-[11%]" />
              <col className="w-[12%]" />
              <col className="w-[13%]" />
              <col className="w-[11%]" />
              <col className="w-[19%]" />
            </colgroup>
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <SortHeader label="Apprenant" column="learner" state={state} go={go} />
                <SortHeader label="Entreprise" column="company" state={state} go={go} />
                <SortHeader label="Date" column="date" state={state} go={go} />
                <th scope="col" className="px-3 py-3 text-left font-semibold">Choix du jour J</th>
                <th scope="col" className="px-3 py-3 text-left font-semibold">Entretien compl.</th>
                <SortHeader label="Suivi" column="status" state={state} go={go} />
                <th scope="col" className="px-3 py-3 text-left font-semibold">Commentaires CME</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((row) => (
                <tr key={row.id} onClick={() => open(row)} className="cursor-pointer border-t border-slate-100 align-top transition hover:bg-indigo-50/40">
                  <td className="px-3 py-3">
                    <button type="button" onClick={(e) => { e.stopPropagation(); open(row) }} className="cursor-pointer text-left font-semibold text-slate-900 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
                      {learnerName(row)}
                    </button>
                    <span className="block truncate text-xs text-slate-500">
                      {row.learner.filiere} · {row.learner.campus}
                    </span>
                  </td>
                  <td className="truncate px-3 py-3 text-slate-700">{row.company.name}</td>
                  <td className="px-3 py-3 tabular-nums text-slate-700">{startDateTime(row, shortDateTime)}</td>
                  <td className="px-3 py-3 text-slate-700">{row.day_choice.label}</td>
                  <td className="px-3 py-3 text-slate-700">
                    <FollowupCell row={row} />
                  </td>
                  <td className="px-3 py-3">
                    <StatusPill status={row.status} />
                    {row.opportunity_type && <span className="mt-1 block text-xs text-slate-500">{row.opportunity_type.label}</span>}
                  </td>
                  <td className="px-3 py-3">
                    <CommentsCell row={row} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* Téléphone : cartes. */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {data.data.map((row) => (
              <li key={row.id}>
                <button type="button" onClick={() => open(row)} className="block w-full cursor-pointer space-y-2 px-4 py-3 text-left text-sm hover:bg-slate-50">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block font-semibold text-slate-900">{learnerName(row)}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {row.company.name} · {startDateTime(row, shortDateTime)}
                      </span>
                    </span>
                    <StatusPill status={row.status} />
                  </span>
                  <span className="block text-xs text-slate-600">
                    Jour J : {row.day_choice.label} · Entretien : {row.followup.requested ? (row.followup.recruiter ? recruiterName(row.followup.recruiter) : 'oui, recruteur non précisé') : 'non'}
                    {row.opportunity_type ? ` · ${row.opportunity_type.label}` : ''}
                  </span>
                  <span className="block text-xs">
                    <CommentsCell row={row} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              {(data.page - 1) * data.per_page + 1}–{(data.page - 1) * data.per_page + data.data.length} sur {data.total}
            </span>
            {data.last_page > 1 && (
              <span className="flex items-center gap-2">
                <button type="button" disabled={data.page <= 1} onClick={() => go({ page: data.page - 1 }, true)} className="min-h-9 cursor-pointer rounded-lg border border-slate-300 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-40">
                  Précédente
                </button>
                <span>
                  Page {data.page} / {data.last_page}
                </span>
                <button type="button" disabled={data.page >= data.last_page} onClick={() => go({ page: data.page + 1 }, true)} className="min-h-9 cursor-pointer rounded-lg border border-slate-300 px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-40">
                  Suivante
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------------ Fenêtre de détail

function PassageDialog({ id, listed, listFetching, onClose }: { id: string; listed: boolean | undefined; listFetching: boolean; onClose: () => void }) {
  const query = useFollowUpDetail(id)
  const queryClient = useQueryClient()
  const closeRef = useRef(onClose)
  const box = useRef<HTMLDivElement>(null)
  // Élément qui avait le focus avant l'ouverture. Ouverture par lien direct : c'est <body>, inutile au retour ;
  // le titre de la page le remplace (contre-revue 4, constat 3).
  const [returnTo] = useState(() => {
    const active = document.activeElement
    return active instanceof HTMLElement && active !== document.body ? active : null
  })
  // Le passage était dans la liste affichée : s'il en sort après une écriture, on le signale (plan, § 3).
  const [wasListed, setWasListed] = useState(false)
  if (listed && !wasListed) setWasListed(true)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const host = box.current
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    const layer = pushLayer('fenetre-suivi')
    const escape = onLayerEscape(layer, () => closeRef.current())
    document.addEventListener('keydown', escape)
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      others.forEach((el) => {
        el.inert = false
      })
      if (returnTo?.isConnected) returnTo.focus()
      else document.querySelector<HTMLElement>('[data-followups-title]')?.focus()
    }
  }, [returnTo])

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

  const missing = query.error instanceof ApiError && query.error.status === 404
  const d = missing ? undefined : query.data
  const stale = query.isError && d !== undefined

  return createPortal(
    <div ref={box} className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-0 sm:p-6 motion-safe:animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Suivi du passage" onKeyDown={trapTab} className="flex min-h-full w-full min-w-0 flex-col bg-slate-50 shadow-2xl [overflow-wrap:anywhere] sm:min-h-0 sm:max-w-4xl sm:rounded-2xl motion-safe:animate-pop-in">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 sm:rounded-t-2xl">
          <div className="min-w-0">
            {d ? (
              <>
                <p className="text-lg font-bold text-slate-900">
                  {d.learner.first_name} {d.learner.last_name} · {d.company.name}
                </p>
                <p className="text-sm text-slate-500">
                  {d.learner.filiere} · {d.learner.campus} · {startDateTime(d, dateTime)} · {d.event.name}
                </p>
                <AdminMention value={d.admin_mention} className="my-1" />
                {/* Fiche jamais relue automatiquement (T-62, décision 10) : heure de SA lecture. */}
                <UpdatedAt at={query.dataUpdatedAt} label="Lu à" />
              </>
            ) : (
              <p className="text-lg font-bold text-slate-900">Suivi du passage</p>
            )}
          </div>
          <button type="button" data-autofocus aria-label="Fermer" onClick={onClose} className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200">
            <XGlyph className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 p-5">
          {query.isPending && (
            <div role="status" aria-label="Chargement…" className="grid gap-4 lg:grid-cols-2">
              {[0, 1].map((i) => (
                <div key={i} className="h-48 rounded-xl bg-slate-200/70 motion-safe:animate-pulse" />
              ))}
            </div>
          )}
          {wasListed && listed === false && !listFetching && (
            <p role="status" className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-sky-200">
              Ce passage n’apparaît plus sur cette page de la liste : il ne correspond plus aux filtres ou a changé de place dans le tri.
            </p>
          )}
          {stale && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <AlertGlyph className="h-4 w-4 shrink-0" />
              <span>Actualisation impossible : vous voyez le dernier suivi chargé, qui peut avoir changé.</span>
              <button type="button" onClick={() => void query.refetch()} className="cursor-pointer font-semibold underline">
                Réessayer
              </button>
            </div>
          )}
          {query.isError && !d && (
            <div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">
              <p>{missing ? 'Ce passage n’existe plus.' : errorText(query.error, 'Le suivi n’a pas pu être chargé.')}</p>
              {!missing && (
                <button type="button" onClick={() => void query.refetch()} className="min-h-9 cursor-pointer rounded-lg bg-indigo-600 px-4 font-semibold text-white">
                  Réessayer
                </button>
              )}
            </div>
          )}
          {d && <PassageBody d={d} reread={{ updateCount: queryClient.getQueryState([...FOLLOW_UPS_KEY, 'detail', id])?.dataUpdateCount ?? 0, fetching: query.isFetching, failed: query.isError, retry: () => void query.refetch() }} />}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      {children}
    </section>
  )
}

/** État de la lecture du détail : un enregistrement refusé (409) attend une relecture RÉUSSIE. */
interface Reread {
  /** Nombre de lectures RÉUSSIES du détail (compteur de la requête) : jamais une heure (contre-revue 2, constat 1). */
  updateCount: number
  fetching: boolean
  failed: boolean
  retry: () => void
}

function PassageBody({ d, reread }: { d: FollowUpDetailResponse; reread: Reread }) {
  const me = useMe().data
  const canManage = me?.permissions.includes(MANAGE) ?? false
  const canCorrect = useCanCorrect('evaluations.update')
  const location = useLocation()
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <Section title="Statut de suivi">
          <StatusEditor d={d} canManage={canManage} reread={reread} />
          <History d={d} />
        </Section>
        <Section title="Entretien complémentaire">
          <FollowupDetail d={d} />
        </Section>
        <Section title={canCorrect ? 'Évaluation de l’entreprise' : 'Évaluation de l’entreprise (lecture seule)'}>
          <EvaluationDetail d={d} />
          {canCorrect && !d.cancelled && (
            <Link to={`/suivi-passages/${d.id}/corriger`} state={{ followUps: `/suivi-passages${location.search}` }} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
              <PencilGlyph className="h-4 w-4" />
              Corriger ce passage
            </Link>
          )}
        </Section>
      </div>
      <Section title={`Commentaires de l’équipe CME (${d.comments.length})`}>
        <Comments d={d} canManage={canManage} />
      </Section>
    </div>
  )
}

type StatusMessage = { tone: 'ok' | 'error'; text: string }

/**
 * Formulaire du statut. Il n'est JAMAIS recréé à la relecture (revue du code T-44, constat 3) : le bouton
 * gardé au focus reste dans la page ; seules ses valeurs repartent de l'état enregistré quand celui-ci change.
 * Le bouton est désactivé par `aria-disabled` (un bouton `disabled` perdrait le focus).
 */
function StatusEditor({ d, canManage, reread }: { d: FollowUpDetailResponse; canManage: boolean; reread: Reread }) {
  const queryClient = useQueryClient()
  const options = useFollowUpOptions()
  const storedType = d.opportunity_type ? String(d.opportunity_type.id) : ''
  const [choice, setChoice] = useState<StatusValue>(d.status.value)
  const [typeId, setTypeId] = useState(storedType)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<StatusMessage | null>(null)
  // Refus 409 : nombre de lectures réussies du détail à sa RÉCEPTION. Une seule relecture du détail est alors
  // lancée (toute lecture plus ancienne est annulée, son résultat écarté) ; seule une lecture réussie qui suit
  // débloque l'enregistrement. On compte, on ne compare jamais des heures (contre-revues T-44, constats 1 et 2).
  const [conflictCount, setConflictCount] = useState<number | null>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const statusGroup = useRef<HTMLDivElement>(null)
  // Nouvel état enregistré lu (révision, statut ou type). Formulaire non modifié, ou déjà égal au nouvel état :
  // il en repart sans bruit. Choix EN COURS différent : il est gardé, le changement est annoncé et aucun envoi
  // n'est possible avant que l'utilisateur ait choisi (contre-revue T-44, constat 2).
  const stored = `${d.revision}-${d.status.value}-${storedType}`
  const [seen, setSeen] = useState({ key: stored, status: d.status.value as StatusValue, type: storedType })
  const [remote, setRemote] = useState(false)
  // Édition en cours (T-62) : statut ou type modifié non enregistré, ou envoi en attente → pas d'actualisation.
  useEditingFlag(canManage && (pending || choice !== d.status.value || (choice === 'concluant' && typeId !== storedType)))
  if (seen.key !== stored) {
    const untouched = choice === seen.status && (choice !== 'concluant' || typeId === seen.type)
    const same = choice === d.status.value && (choice !== 'concluant' || typeId === storedType)
    setSeen({ key: stored, status: d.status.value, type: storedType })
    if (untouched || same) {
      setChoice(d.status.value)
      setTypeId(storedType)
      setRemote(false)
    } else {
      setRemote(true)
    }
  }

  if (!canManage) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <StatusPill status={d.status} />
        {d.opportunity_type && <span className="text-slate-700">{d.opportunity_type.label}</span>}
      </p>
    )
  }

  // Types proposés : actifs, plus le type déjà enregistré même désactivé (décision 5).
  const types = (options.data?.opportunity_types ?? []).filter((t) => t.active || t.id === d.opportunity_type?.id)
  const newType = choice === 'concluant' ? (typeId ? Number(typeId) : null) : null
  const changed = choice !== d.status.value || newType !== (d.status.value === 'concluant' ? (d.opportunity_type?.id ?? null) : null)
  const missingType = choice === 'concluant' && newType === null
  const blocked = conflictCount !== null && reread.updateCount <= conflictCount
  const canSave = changed && !missingType && !pending && !blocked && !remote

  const save = async () => {
    if (!canSave) return
    setPending(true)
    setMessage(null)
    setConflictCount(null)
    const detailKey = [...FOLLOW_UPS_KEY, 'detail', String(d.id)]
    // Session au départ : une opération d'une session précédente se termine SANS aucun effet (message,
    // relecture) sur la session suivante (revue du code T-62, constat 2).
    const epoch = currentSessionEpoch()
    let conflict = false
    try {
      const saved = await changeStatus(d.id, { status: choice, opportunity_type_id: newType, expected_revision: d.revision, expected_status: d.status.value })
      queryClient.setQueryData(detailKey, saved.data)
      setMessage({ tone: 'ok', text: 'Statut enregistré.' })
    } catch (e) {
      if (isStaleSession(e)) return
      // 409 : le suivi a changé depuis l'affichage ; on relit l'état courant, sans rejouer l'écriture.
      if (e instanceof ApiError && e.status === 409) {
        conflict = true
        setConflictCount(queryClient.getQueryState(detailKey)?.dataUpdateCount ?? 0)
        void queryClient.refetchQueries({ queryKey: detailKey, exact: true })
      } else setMessage({ tone: 'error', text: errorText(e, 'Le statut n’a pas pu être enregistré.') })
    } finally {
      if (epoch === currentSessionEpoch()) {
      setPending(false)
      // Liste, compteurs, bandeau et détail relus après chaque essai (plan, § 3). Après un 409, le détail est
      // relu UNE fois, par la relecture ci-dessus : la relecture générale ne l'annule pas (contre-revue 2, constat 2).
      void queryClient.invalidateQueries({
        queryKey: FOLLOW_UPS_KEY,
        predicate: (q) => !conflict || JSON.stringify(q.queryKey) !== JSON.stringify(detailKey),
      })
      }
    }
  }

  // Retour à l'état enregistré (« Annuler », « Voir le nouvel état ») : le bouton cliqué disparaît, le focus va
  // sur le statut coché pour rester dans la fenêtre (contre-revues T-44 : 2, constat 3 ; 3, constat 2).
  const restoreStored = () => {
    flushSync(() => {
      setChoice(d.status.value)
      setTypeId(storedType)
      setRemote(false)
    })
    statusGroup.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }

  const conflict = conflictCount === null || (remote && !blocked) ? null : !blocked
    ? 'Ce suivi a été modifié entre-temps : l’état actuel est affiché. Vérifiez-le avant de recommencer.'
    : reread.failed && !reread.fetching
      ? 'Ce suivi a été modifié entre-temps, mais son état actuel n’a pas pu être relu. Relisez-le avant de le modifier.'
      : 'Ce suivi a été modifié entre-temps : relecture de l’état actuel…'

  return (
    <div className="space-y-3">
      <div ref={statusGroup} role="radiogroup" aria-label="Statut de suivi" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
        {STATUSES.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={choice === s.value}
            disabled={pending}
            onClick={() => setChoice(s.value)}
            className={`min-h-9 cursor-pointer rounded-lg text-sm transition ${choice === s.value ? 'bg-white font-semibold text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      {choice === 'concluant' && (
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-slate-700">Type final (obligatoire)</span>
          <select value={typeId} disabled={pending} onChange={(e) => setTypeId(e.target.value)} className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Choisir…</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
                {t.active ? '' : ' (désactivé)'}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button ref={saveButton} type="button" aria-disabled={!canSave} onClick={() => void save()} className="min-h-10 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-indigo-600">
          {pending ? 'Enregistrement…' : 'Enregistrer le statut'}
        </button>
        {changed && !pending && (
          <button type="button" onClick={restoreStored} className="cursor-pointer text-sm font-semibold text-slate-600 underline">
            Annuler
          </button>
        )}
      </div>
      {remote && (
        <div role="alert" className="space-y-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <p>
            Ce suivi a été modifié par quelqu’un d’autre : il est maintenant « {d.status.label}
            {d.opportunity_type ? ` (${d.opportunity_type.label})` : ''} ». Votre choix n’est pas enregistré.
          </p>
          <p className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                // Le bouton disparaît : le focus va sur l'enregistrement (contre-revue 2, constat 3).
                flushSync(() => setRemote(false))
                saveButton.current?.focus()
              }}
              className="min-h-8 cursor-pointer rounded-lg bg-amber-600 px-3 font-semibold text-white">
              Garder mon choix
            </button>
            <button
              type="button"
              onClick={restoreStored}
              className="min-h-8 cursor-pointer rounded-lg border border-amber-300 bg-white px-3 font-semibold">
              Voir le nouvel état
            </button>
          </p>
        </div>
      )}
      {conflict && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-amber-800">
          <span>{conflict}</span>
          {blocked && reread.failed && !reread.fetching && (
            <button type="button" onClick={reread.retry} className="cursor-pointer font-semibold underline">
              Réessayer
            </button>
          )}
        </p>
      )}
      {message && (
        <p role={message.tone === 'ok' ? 'status' : 'alert'} className={`text-sm ${message.tone === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
          {message.text}
        </p>
      )}
    </div>
  )
}

function History({ d }: { d: FollowUpDetailResponse }) {
  if (d.history.length === 0) return <p className="mt-3 text-xs text-slate-500">Historique : aucun changement.</p>
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">
        Historique : {d.history.length} changement{d.history.length > 1 ? 's' : ''} · dernier par {d.history[0].by} le {dateTime(d.history[0].at)}
      </summary>
      <ol className="mt-2 space-y-1 text-xs text-slate-600">
        {d.history.map((h) => (
          <li key={h.id}>
            {dateTime(h.at)} · {h.by} : {h.from.label} → {h.to.label}
            {h.opportunity_type ? ` (${h.opportunity_type.label})` : ''}
          </li>
        ))}
      </ol>
    </details>
  )
}

function FollowupDetail({ d }: { d: FollowUpDetailResponse }) {
  const f = d.followup
  if (!f.requested) return <p className="text-sm text-slate-700">Non demandé.</p>
  if (f.recruiter) {
    const r = f.recruiter
    return (
      <div className="text-sm text-slate-700">
        <p>
          Demandé · Recruteur : <span className="font-semibold text-slate-900">{recruiterName(r)}</span>
          {recruiterJob(r) ? ` (${recruiterJob(r)})` : ''}
        </p>
        {recruiterContacts(r).length > 0 && <p className="text-xs text-slate-500">{recruiterContacts(r).join(' · ')}</p>}
        {/* Ni e-mail ni téléphone (T-67) : contact de l'entreprise, pour savoir qui appeler. */}
        {!r.email && !r.phone && <CompanyContact contact={f.company_contact} />}
      </div>
    )
  }
  // Recruteur facultatif (décision 15) : aucun nom de personne n'est déduit.
  return (
    <div className="text-sm text-slate-700">
      <p>Demandé · Recruteur non précisé</p>
      <CompanyContact contact={f.company_contact} />
    </div>
  )
}

function CompanyContact({ contact }: { contact: FollowUpDetailResponse['followup']['company_contact'] }) {
  return (
    <p className="text-xs text-slate-500">
      {contact ? `Contact de l’entreprise : ${[contact.name, contact.email].filter(Boolean).join(' · ')}` : 'Aucun contact enregistré pour l’entreprise.'}
    </p>
  )
}

function EvaluationDetail({ d }: { d: FollowUpDetailResponse }) {
  const e = d.evaluation
  if (d.cancelled) return <p className="text-sm text-slate-600">Passage annulé par {d.cancelled_by_admin ? 'l’administration' : 'l’entreprise'}.</p>
  if (!e) return <p className="text-sm text-slate-600">Aucune évaluation enregistrée.</p>
  const levels = e.levels.filter((l) => l.value !== null)
  return (
    <div className="space-y-1 text-sm text-slate-700">
      <p>
        Suite envisagée : <span className="font-semibold text-slate-900">{e.outcome_label}</span>
        {e.opportunities.length > 0 && ` · ${e.opportunities.join(', ')}`}
      </p>
      {levels.length > 0 && <p>{levels.map((l) => `${l.label} : ${l.value_label ?? l.value}`).join(' · ')}</p>}
      {e.strengths.length > 0 && <p>Points forts : {e.strengths.join(', ')}</p>}
      {e.improvements.length > 0 && <p>Points à améliorer : {e.improvements.join(', ')}</p>}
      {e.comment && <p className="whitespace-pre-line text-slate-600">« {e.comment} »</p>}
      {d.last_saved && (
        <p className="pt-1 text-xs text-slate-500">
          Dernière modification par {d.last_saved.by}, le {dateTime(d.last_saved.at)}
        </p>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Commentaires

function Counter({ length }: { length: number }) {
  return <span className={`text-xs tabular-nums ${length > COMMENT_MAX ? 'text-red-700' : 'text-slate-500'}`}>{length.toLocaleString('fr-FR')} / 2 000</span>
}

/**
 * Le focus est-il resté sur l'opération (l'un de ses contrôles) ou perdu ? Sinon l'utilisateur a continué au
 * clavier pendant l'envoi : la réponse ne le déplace pas (contre-revue 5, constat 2).
 */
function focusStayedOn(controls: (HTMLElement | null)[]): boolean {
  const active = document.activeElement
  return !active || active === document.body || controls.includes(active as HTMLElement)
}

function Comments({ d, canManage }: { d: FollowUpDetailResponse; canManage: boolean }) {
  const queryClient = useQueryClient()
  const [text, setText] = useState('')
  const newField = useRef<HTMLTextAreaElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Nouveau commentaire en cours de rédaction ou d'envoi (T-62) : pas d'actualisation.
  useEditingFlag(text.trim() !== '' || pending)
  const reread = () => void queryClient.invalidateQueries({ queryKey: FOLLOW_UPS_KEY })

  const add = async () => {
    if (pending || text.trim() === '') return
    setPending(true)
    setError(null)
    const epoch = currentSessionEpoch()
    try {
      await addComment(d.id, text.trim())
      setText('')
    } catch (e) {
      if (!isStaleSession(e)) setError(errorText(e, 'Le commentaire n’a pas pu être ajouté.'))
    } finally {
      // Opération d'une session précédente : aucun effet (revue du code T-62, constat 2).
      if (epoch === currentSessionEpoch()) {
      // Pendant l'envoi, le champ est en lecture seule et « Ajouter » garde le focus (`aria-disabled`) ; à la
      // réponse, le focus va au champ si l'utilisateur n'est pas passé ailleurs (contre-revues 4 et 5, constat 1/2).
      const stayed = focusStayedOn([newField.current, addButton.current])
      flushSync(() => setPending(false))
      if (stayed) newField.current?.focus()
      reread()
      }
    }
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <div>
          <label htmlFor={`commentaire-${d.id}`} className="sr-only">
            Nouveau commentaire
          </label>
          <textarea
            ref={newField}
            id={`commentaire-${d.id}`}
            rows={3}
            maxLength={COMMENT_MAX}
            value={text}
            readOnly={pending}
            onChange={(e) => setText(e.target.value)}
            placeholder="Votre avis ou la relance effectuée…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <div className="mt-1 flex items-center justify-between gap-2">
            <Counter length={text.length} />
            <button ref={addButton} type="button" aria-disabled={pending || text.trim() === ''} onClick={() => void add()} className="min-h-9 cursor-pointer rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-indigo-600">
              {pending ? 'Ajout…' : 'Ajouter'}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-1 text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
      {d.comments.length === 0 ? (
        <p className="text-sm text-slate-500">Aucun commentaire.</p>
      ) : (
        <ul className="space-y-3">
          {d.comments.map((c) => (
            <CommentItem key={c.id} passage={d.id} c={c} onDone={reread} onGone={() => newField.current?.focus()} />
          ))}
        </ul>
      )}
      <p className="text-xs text-slate-500">Jamais visible par l’entreprise ni l’apprenant.</p>
    </div>
  )
}

/**
 * Un commentaire. Chaque transition garde le focus dans la fenêtre (contre-revue 4, constat 1) : ouverture →
 * champ de correction ou « Annuler » de la confirmation ; retour → bouton d'origine ; suppression réussie →
 * champ du nouveau commentaire (`onGone`) ; échec → le formulaire resté ouvert.
 */
function CommentItem({ passage, c, onDone, onGone }: { passage: number; c: Comment; onDone: () => void; onGone: () => void }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [text, setText] = useState(c.body)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // « Corriger » ou « Supprimer » ouvert, dès l'ouverture et avant toute frappe (T-62) : pas d'actualisation.
  useEditingFlag(mode !== 'view' || pending)
  const editButton = useRef<HTMLButtonElement>(null)
  const deleteButton = useRef<HTMLButtonElement>(null)
  const editField = useRef<HTMLTextAreaElement>(null)
  const keepComment = useRef<HTMLButtonElement>(null)
  const saveEdit = useRef<HTMLButtonElement>(null)
  const confirmDelete = useRef<HTMLButtonElement>(null)

  const show = (next: 'view' | 'edit' | 'delete', target: RefObject<HTMLElement | null>) => {
    flushSync(() => setMode(next))
    target.current?.focus()
  }

  const run = async (kind: 'edit' | 'delete', action: () => Promise<unknown>, fallback: string) => {
    if (pending || (kind === 'edit' && text.trim() === '')) return
    setPending(true)
    setError(null)
    const epoch = currentSessionEpoch()
    let ok = false
    try {
      await action()
      ok = true
    } catch (e) {
      if (!isStaleSession(e)) setError(e instanceof ApiError && e.status === 404 ? 'Ce commentaire n’existe plus : il a été supprimé entre-temps.' : errorText(e, fallback))
    } finally {
      // Opération d'une session précédente : aucun effet (revue du code T-62, constat 2).
      if (epoch === currentSessionEpoch()) {
      // Mesuré AVANT le retour en lecture, qui retire les contrôles de l'opération (contre-revue 5, constat 2).
      const stayed = focusStayedOn(kind === 'edit' ? [editField.current, saveEdit.current] : [confirmDelete.current, keepComment.current])
      flushSync(() => {
        setPending(false)
        if (ok) setMode('view')
      })
      if (stayed) {
        if (ok && kind === 'delete') onGone()
        else if (ok) editButton.current?.focus()
        else (kind === 'edit' ? editField : keepComment).current?.focus()
      }
      onDone()
      }
    }
  }

  return (
    <li className={`border-l-2 pl-3 text-sm ${c.mine ? 'border-indigo-500' : 'border-slate-300'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <p>
          <span className="font-semibold text-slate-900">{c.author}</span>
          <span className="text-xs text-slate-500">
            {' '}
            · {dateTime(c.created_at)}
            {c.mine ? ' · vous' : ''}
            {c.edited_at ? ' · corrigé' : ''}
          </span>
        </p>
        {c.can_edit && mode === 'view' && (
          <span className="flex gap-3 text-xs font-semibold">
            <button ref={editButton} type="button" onClick={() => { setText(c.body); show('edit', editField) }} className="inline-flex cursor-pointer items-center gap-1 text-indigo-700 hover:underline">
              <PencilGlyph className="h-3.5 w-3.5" />
              Corriger
            </button>
            <button ref={deleteButton} type="button" onClick={() => show('delete', keepComment)} className="cursor-pointer text-red-700 hover:underline">
              Supprimer
            </button>
          </span>
        )}
      </div>
      {mode === 'edit' ? (
        <div className="mt-1">
          <label htmlFor={`correction-${c.id}`} className="sr-only">
            Corriger le commentaire
          </label>
          <textarea ref={editField} id={`correction-${c.id}`} rows={3} maxLength={COMMENT_MAX} value={text} readOnly={pending} onChange={(e) => setText(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <Counter length={text.length} />
            <span className="flex gap-2">
              <button type="button" disabled={pending} onClick={() => show('view', editButton)} className="min-h-9 cursor-pointer rounded-lg border border-slate-300 px-3 text-sm font-semibold">
                Annuler
              </button>
              <button ref={saveEdit} type="button" aria-disabled={pending || text.trim() === ''} onClick={() => void run('edit', () => updateComment(passage, c.id, text.trim()), 'La correction n’a pas pu être enregistrée.')} className="min-h-9 cursor-pointer rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white aria-disabled:cursor-not-allowed aria-disabled:opacity-40">
                Enregistrer
              </button>
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-0.5 whitespace-pre-line break-words text-slate-700">{c.body}</p>
      )}
      {mode === 'delete' && (
        <div role="group" aria-label="Confirmer la suppression" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900 ring-1 ring-red-200">
          <span>Supprimer définitivement ce commentaire ?</span>
          <button ref={confirmDelete} type="button" aria-disabled={pending} onClick={() => void run('delete', () => deleteComment(passage, c.id), 'Le commentaire n’a pas pu être supprimé.')} className="min-h-8 cursor-pointer rounded-lg bg-red-600 px-3 font-semibold text-white aria-disabled:cursor-not-allowed aria-disabled:opacity-40">
            Supprimer
          </button>
          <button ref={keepComment} type="button" disabled={pending} onClick={() => show('view', deleteButton)} className="min-h-8 cursor-pointer rounded-lg border border-red-300 bg-white px-3 font-semibold">
            Annuler
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  )
}
