import { useEffect, useState, type ReactNode } from 'react'
import { average, percent, plural, type Overview } from './statsApi'

/**
 * Vue « Graphiques » de la vue globale (plan T-60, demande du 08/12) : graphiques DESSINÉS À LA MAIN (SVG et
 * blocs), sans bibliothèque. Mêmes données que la vue « Schéma » (réponse du serveur), rien n'est recalculé :
 * seules des proportions d'affichage sont dérivées. Chaque graphique porte un texte lisible (aria-label) et
 * ses nombres visibles ; bulle au survol par `title`. Animation d'entrée désactivée si l'utilisateur
 * demande moins d'animations.
 */

const OUTCOME_COLORS: Record<string, string> = { retenu: '#10b981', a_l_etude: '#f59e0b', non_retenu: '#f43f5e', none: '#94a3b8' }
const LEVEL_COLORS = ['#f43f5e', '#f59e0b', '#0ea5e9', '#10b981']

/** Vrai après la première image : les longueurs passent de 0 à leur valeur (transition CSS). */
function useGrow(): boolean {
  const [grown, setGrown] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setGrown(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return grown
}

const ratio = (value: number, max: number) => (max > 0 ? Math.min(1, value / max) : 0)
const pct = (value: number, total: number) => (total > 0 ? Math.round((value / total) * 100) : 0)

function ChartCard({ title, unit, children }: { title: string; unit: string; children: ReactNode }) {
  return (
    <figure className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 motion-safe:animate-fade-in">
      <figcaption className="mb-4">
        <span className="block font-semibold text-slate-900">{title}</span>
        <span className="text-sm text-slate-500">{unit}</span>
      </figcaption>
      {children}
    </figure>
  )
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </p>
  )
}

/** Anneau des suites envisagées (en passages), total au centre. */
function OutcomeDonut({ d, grown }: { d: Overview; grown: boolean }) {
  const total = d.counters.passages
  const r = 56
  const circumference = 2 * Math.PI * r
  const lengths = d.outcomes.map((o) => (grown ? ratio(o.passages, total) * circumference : 0))
  const segments = d.outcomes.map((o, i) => ({ ...o, length: lengths[i], offset: lengths.slice(0, i).reduce((sum, l) => sum + l, 0) }))
  const label = `Suite envisagée : ${d.outcomes.map((o) => `${o.label} ${o.passages}`).join(', ')}, sur ${plural(total, 'passage')}`
  return (
    <ChartCard title="Suite envisagée" unit="en passages">
      <div className="flex flex-wrap items-center gap-6">
        <svg width="150" height="150" viewBox="0 0 150 150" role="img" aria-label={label} className="shrink-0">
          <circle cx="75" cy="75" r={r} fill="none" stroke="#f1f5f9" strokeWidth="20" />
          {segments.map((s) =>
            s.passages > 0 ? (
              <circle
                key={s.key}
                cx="75"
                cy="75"
                r={r}
                fill="none"
                stroke={OUTCOME_COLORS[s.key] ?? '#6366f1'}
                strokeWidth="20"
                strokeDasharray={`${s.length} ${circumference}`}
                strokeDashoffset={-s.offset}
                transform="rotate(-90 75 75)"
                className="transition-all duration-700 ease-out motion-reduce:transition-none"
              >
                <title>{`${s.label} : ${plural(s.passages, 'passage')} (${pct(s.passages, total)} %)`}</title>
              </circle>
            ) : null,
          )}
          <text x="75" y="73" textAnchor="middle" className="fill-slate-900 text-[26px] font-bold">
            {total}
          </text>
          <text x="75" y="93" textAnchor="middle" className="fill-slate-500 text-xs">
            {total > 1 ? 'passages' : 'passage'}
          </text>
        </svg>
        <ul className="space-y-1.5 text-sm">
          {d.outcomes.map((o) => (
            <li key={o.key} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: OUTCOME_COLORS[o.key] }} />
              <span className={o.key === 'none' ? 'text-slate-500' : 'text-slate-700'}>{o.label}</span>
              <span className="font-semibold tabular-nums text-slate-900">{o.passages}</span>
              {total > 0 && <span className="text-xs text-slate-500">({pct(o.passages, total)} %)</span>}
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  )
}

/** Jauge du taux d'évaluation et barres d'intérêt (apprenants distincts). */
function EvaluationGauge({ d, grown }: { d: Overview; grown: boolean }) {
  const c = d.counters
  const arc = Math.PI * 60
  const filled = grown && c.evaluation_rate !== null ? (c.evaluation_rate / 100) * arc : 0
  const bars = [
    { label: 'Apprenants rencontrés', value: c.learners, text: `${c.learners} / ${c.enrolled_learners}`, max: c.enrolled_learners, color: '#0ea5e9' },
    { label: 'Intéressants', value: c.interested_learners, text: String(c.interested_learners), max: c.enrolled_learners, color: '#f59e0b' },
    { label: 'Adéquats', value: c.retained_learners, text: String(c.retained_learners), max: c.enrolled_learners, color: '#10b981' },
  ]
  return (
    <ChartCard title="Évaluation et intérêt" unit="statut des passages · apprenants distincts">
      <div className="flex flex-wrap items-center gap-6">
        <svg width="170" height="104" viewBox="-10 0 170 104" role="img" aria-label={`Taux d’évaluation ${percent(c.evaluation_rate)} : ${plural(c.evaluated, 'évalué')}, ${c.to_evaluate} à évaluer`} className="shrink-0">
          <path d="M15 85 A60 60 0 0 1 135 85" fill="none" stroke="#f1f5f9" strokeWidth="16" strokeLinecap="round" />
          {c.evaluation_rate !== null && c.evaluation_rate > 0 && (
            <path d="M15 85 A60 60 0 0 1 135 85" fill="none" stroke="#6366f1" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${filled} ${arc}`} className="transition-all duration-700 ease-out motion-reduce:transition-none">
              <title>{`Taux d’évaluation : ${percent(c.evaluation_rate)}`}</title>
            </path>
          )}
          <text x="75" y="76" textAnchor="middle" className="fill-slate-900 text-2xl font-bold">
            {percent(c.evaluation_rate)}
          </text>
          <text x="75" y="97" textAnchor="middle" className="fill-slate-500 text-[11px]">
            {`${plural(c.evaluated, 'évalué')} · ${c.to_evaluate} à évaluer`}
          </text>
        </svg>
        <div className="min-w-40 flex-1 space-y-3 text-sm">
          {bars.map((b) => (
            <div key={b.label} title={`${b.label} : ${b.text}`}>
              <div className="flex justify-between text-slate-700">
                <span>{b.label}</span>
                <span className="font-semibold tabular-nums text-slate-900">{b.text}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full transition-all duration-700 ease-out motion-reduce:transition-none" style={{ width: `${grown ? ratio(b.value, b.max) * 100 : 0}%`, background: b.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </ChartCard>
  )
}

/** Barres empilées des niveaux 1 à 4 par critère, moyenne à droite. */
function LevelStacks({ d, grown }: { d: Overview; grown: boolean }) {
  return (
    <ChartCard title="Niveaux par critère" unit="répartition des niveaux 1 à 4 · moyenne">
      <ul className="space-y-3.5 text-sm">
        {d.levels.map((l) => (
          <li key={l.key}>
            <div className="mb-1 flex justify-between gap-2">
              <span className="truncate text-slate-700">{l.label}</span>
              <span className="whitespace-nowrap tabular-nums">
                <span className={`font-semibold ${l.average === null ? 'text-slate-400' : 'text-slate-900'}`}>{average(l.average)}</span>
                <span className="ml-1 text-xs text-slate-500">· {plural(l.count, 'valeur')}</span>
              </span>
            </div>
            <div role="img" aria-label={`${l.label} : ${l.distribution.map((x) => `niveau ${x.level} ${x.passages}`).join(', ')} ; moyenne ${average(l.average)}`} className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-slate-100">
              {l.count > 0 &&
                l.distribution.map((x) =>
                  x.passages > 0 ? (
                    <span
                      key={x.level}
                      title={`Niveau ${x.level} – ${x.label} : ${x.passages}`}
                      className="h-full transition-all duration-700 ease-out motion-reduce:transition-none"
                      style={{ width: `${grown ? (x.passages / l.count) * 100 : 0}%`, background: LEVEL_COLORS[x.level - 1] }}
                    />
                  ) : null,
                )}
            </div>
          </li>
        ))}
      </ul>
      <Legend items={[1, 2, 3, 4].map((n) => ({ label: `Niveau ${n}`, color: LEVEL_COLORS[n - 1] }))} />
    </ChartCard>
  )
}

interface Group {
  key: string | number
  label: string
  values: { name: string; value: number; color: string }[]
}

/** Colonnes groupées (passages et apprenants) : filière, campus, événement. */
function Columns({ groups, ariaLabel, grown }: { groups: Group[]; ariaLabel: string; grown: boolean }) {
  if (groups.length === 0) return <p className="text-sm text-slate-500">Aucune donnée pour ces filtres.</p>
  const max = Math.max(1, ...groups.flatMap((g) => g.values.map((v) => v.value)))
  return (
    <div role="img" aria-label={ariaLabel} className="flex h-44 items-end gap-4 overflow-x-auto border-b border-slate-200 pb-0">
      {groups.map((g) => (
        <div key={g.key} className="flex min-w-16 flex-1 shrink-0 flex-col items-center">
          <div className="flex h-36 w-full items-end justify-center gap-1">
            {g.values.map((v) => (
              <div key={v.name} className="flex w-6 flex-col items-center justify-end" title={`${g.label} – ${v.name} : ${v.value}`}>
                <span className="mb-0.5 text-[11px] font-semibold tabular-nums text-slate-700">{v.value}</span>
                <span className="w-full rounded-t-md transition-all duration-700 ease-out motion-reduce:transition-none" style={{ height: `${grown ? ratio(v.value, max) * 112 : 0}px`, background: v.color }} />
              </div>
            ))}
          </div>
          <span className="mt-1.5 max-w-full truncate pb-1 text-xs text-slate-600" title={g.label}>
            {g.label}
          </span>
        </div>
      ))}
    </div>
  )
}

/** Barres horizontales (opportunités, points cités, classements). */
function HBars({ rows, grown, max }: { rows: { key: string | number; label: string; value: number; color: string; tone?: string }[]; grown: boolean; max?: number }) {
  if (rows.length === 0) return <p className="text-sm text-slate-500">Aucune donnée pour ces filtres.</p>
  const top = max ?? Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2.5 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2rem] items-center gap-3" title={`${r.label} : ${r.value}`}>
          <span className={`truncate ${r.tone ?? 'text-slate-700'}`}>{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full transition-all duration-700 ease-out motion-reduce:transition-none" style={{ width: `${grown ? ratio(r.value, top) * 100 : 0}%`, background: r.color }} />
          </span>
          <span className="text-right font-semibold tabular-nums text-slate-900">{r.value}</span>
        </li>
      ))}
    </ul>
  )
}

export default function StatsCharts({ d }: { d: Overview }) {
  const grown = useGrow()
  const pair = (passages: number, learners: number, color: string, light: string) => [
    { name: 'Passages', value: passages, color },
    { name: 'Apprenants', value: learners, color: light },
  ]
  const opportunityAndTags = [
    ...d.opportunities.map((o) => ({ key: `o${o.id}`, label: o.label, value: o.passages, color: '#0ea5e9' })),
    ...d.tags.strengths.map((t) => ({ key: `f${t.id}`, label: `+ ${t.label}`, value: t.passages, color: '#10b981', tone: 'text-emerald-700' })),
    ...d.tags.improvements.map((t) => ({ key: `a${t.id}`, label: `− ${t.label}`, value: t.passages, color: '#f59e0b', tone: 'text-amber-700' })),
  ]

  return (
    // Pistes en minmax(0, 1fr) et cartes en min-w-0 : un graphique large défile DANS sa carte, la page ne
    // déborde jamais (contre-revue T-60, constat 1).
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
      <OutcomeDonut d={d} grown={grown} />
      <EvaluationGauge d={d} grown={grown} />
      <LevelStacks d={d} grown={grown} />
      <ChartCard title="Par filière et par campus" unit="passages et apprenants distincts">
        <Columns
          grown={grown}
          ariaLabel={[...d.by_filiere, ...d.by_campus].map((r) => `${r.label} : ${plural(r.passages, 'passage')}, ${plural(r.learners, 'apprenant')}`).join(' ; ') || 'Aucune donnée'}
          groups={[
            ...d.by_filiere.map((r) => ({ key: `f${r.id}`, label: r.label.split(' – ')[0], values: pair(r.passages, r.learners, '#6366f1', '#c7d2fe') })),
            ...d.by_campus.map((r) => ({ key: `c${r.id}`, label: r.label, values: pair(r.passages, r.learners, '#10b981', '#a7f3d0') })),
          ]}
        />
        <Legend items={[{ label: 'Passages (filière)', color: '#6366f1' }, { label: 'Passages (campus)', color: '#10b981' }, { label: 'Apprenants (teinte claire)', color: '#cbd5e1' }]} />
      </ChartCard>
      <ChartCard title="Opportunités et points cités" unit="en passages ; une opportunité au plus par passage, plusieurs points forts ou à améliorer possibles">
        <HBars rows={opportunityAndTags} grown={grown} max={Math.max(1, d.counters.passages)} />
      </ChartCard>
      <ChartCard title="Classements" unit="10 premiers, en passages">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Entreprises</p>
        <HBars rows={d.top_companies.map((r) => ({ key: r.id, label: r.name, value: r.passages, color: '#6366f1' }))} grown={grown} />
        <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Apprenants</p>
        <HBars rows={d.top_learners.map((r) => ({ key: r.id, label: `${r.first_name} ${r.last_name}`, value: r.passages, color: '#10b981' }))} grown={grown} />
      </ChartCard>
      {(d.by_event.length > 1 || d.event_ids.length > 1) && (
        <ChartCard title="Par événement" unit="passages et apprenants distincts">
          <Columns
            grown={grown}
            ariaLabel={d.by_event.map((r) => `${r.label} : ${plural(r.passages, 'passage')}, ${plural(r.learners, 'apprenant')}`).join(' ; ') || 'Aucune donnée'}
            groups={d.by_event.map((r) => ({ key: r.id, label: r.label, values: pair(r.passages, r.learners, '#8b5cf6', '#ddd6fe') }))}
          />
        </ChartCard>
      )}
    </div>
  )
}
