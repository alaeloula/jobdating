import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { AlertGlyph, CalendarGlyph, EmptyState } from '../companies/ui'
import { ApiError } from '../lib/api'
import UpdatedAt from '../lib/UpdatedAt'
import StatsCharts from './StatsCharts'
import { average, percent, plural, type FilterPart, type Overview } from './statsApi'

/**
 * Vue globale des statistiques, partagée par l'écran Statistiques et le Tableau de bord (`/pilotage`,
 * plan T-62 v1.3, § 3.4) : même affichage, même réponse du serveur. Extrait de `StatsPage.tsx` sans
 * changement d'affichage.
 */

export function FilterSummary({ parts }: { parts: FilterPart[] }) {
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

export function Loaded<T extends { filters: FilterPart[] }>({ query, what, children }: { query: UseQueryResult<T>; what: string; children: (data: T) => ReactNode }) {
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
          <span>Actualisation impossible : vous voyez le dernier résultat chargé pour ces filtres. Nouvel essai automatique à la prochaine actualisation.</span>
          <button type="button" onClick={() => void query.refetch()} className="cursor-pointer font-semibold underline">
            Réessayer
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <FilterSummary parts={data.filters} />
        <UpdatedAt at={query.dataUpdatedAt} />
      </div>
      {children(data)}
    </div>
  )
}

// ------------------------------------------------------------------ Vue globale

export function Metric({ label, value, hint, tone = 'neutral' }: { label: string; value: string | number; hint?: string; tone?: 'neutral' | 'success' | 'warning' }) {
  const tones = { neutral: 'bg-white ring-slate-200 text-slate-900', success: 'bg-emerald-50 ring-emerald-200 text-emerald-800', warning: 'bg-amber-50 ring-amber-200 text-amber-800' }
  return (
    <div className={`rounded-2xl p-4 shadow-sm ring-1 ${tones[tone]}`}>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

export function Card({ title, unit, children }: { title: string; unit?: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <h2 className="mb-4 font-semibold text-slate-900">
        {title} {unit && <span className="text-sm font-normal text-slate-500">({unit})</span>}
      </h2>
      {children}
    </div>
  )
}

export function Bars({ rows, max, color = 'bg-indigo-500', suffix }: { rows: { key: string | number; label: string; value: number; muted?: boolean; extra?: string }[]; max: number; color?: string; suffix?: string }) {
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

export function OverviewContent({ d, charts }: { d: Overview; charts: boolean }) {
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
        <Metric label="Apprenants adéquats" value={c.retained_learners} hint={`${plural(c.retained_passages, 'passage correspondant', 'passages correspondants')}`} tone="success" />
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

export function Ranking({ title, rows }: { title: string; rows: { id: number; label: string; value: number }[] }) {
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

