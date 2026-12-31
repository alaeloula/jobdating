import { useState } from 'react'
import { EmptyState, HandshakeGlyph, SearchGlyph } from '../companies/ui'
import { useEditingFlag } from '../lib/editing'
import AgreementRow from './AgreementRow'
import { matchesFilter, matchesName, type AgreementEvent, type AgreementFilter, type Row } from './api'
import FailureMessage from './FailureMessage'
import { focusTick } from './focus'
import { field } from './styles'
import { tickKey, type useTicks } from './useTicks'

const FILTERS: [AgreementFilter, string][] = [['all', 'Toutes'], ['unsigned', 'Non signées'], ['signed', 'Signées']]

interface Props {
  event: AgreementEvent
  rows: Row[]
  /** Entreprises dont la case est cochée à l'écran, envois en attente compris. */
  signed: Set<number>
  today: string
  ticks: ReturnType<typeof useTicks>
}

export default function AgreementList({ event, rows, signed, today, ticks }: Props) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<AgreementFilter>('all')
  /** Lignes que l'on vient de cocher (vrai) ou décocher : gardées à leur place jusqu'au prochain filtre ou à la prochaine recherche. */
  const [kept, setKept] = useState<Record<string, boolean>>({})
  /** Convention dont la suppression est demandée : son identifiant, donc jamais celle recochée entre-temps. */
  const [confirming, setConfirming] = useState<number | null>(null)
  const { pending, failures, toggle, dismiss } = ticks
  // Demande devenue impossible : oubliée, elle ne revient pas si l'événement redevient modifiable.
  if (confirming !== null && !(event.editable && rows.some((r) => r.agreement?.id === confirming))) setConfirming(null)
  // Gardée seulement tant qu'elle montre le résultat de ce geste : un refus, une autre personne ou un autre événement y
  // met fin (revue T-70, constats 1 et 3). Réponse perdue : la prochaine relecture peut encore le confirmer.
  const stillKept = Object.entries(kept).filter(([key, wanted]) =>
    rows.some((r) => tickKey(event.id, r.company.id) === key && (signed.has(r.company.id) === wanted || failures[key]?.uncertain)),
  )
  if (stillKept.length < Object.keys(kept).length) setKept(Object.fromEntries(stillKept))
  // Pas de relecture automatique pendant une confirmation ni un enregistrement.
  useEditingFlag(Object.keys(pending).length > 0 || confirming !== null)

  /** Nouvelle recherche ou nouveau filtre : la liste est refaite. */
  const renew = () => {
    setKept({})
    setConfirming(null) // sa ligne peut disparaître : une demande invisible bloquerait l'actualisation
  }
  const change = (row: Row) => {
    setKept({ ...kept, [tickKey(event.id, row.company.id)]: row.agreement === null })
    toggle(event, row)
  }

  const counts: Record<AgreementFilter, number> = { all: rows.length, unsigned: rows.length - signed.size, signed: signed.size }
  const visible = rows.filter((r) => matchesName(r.company.name, search) && (matchesFilter(signed.has(r.company.id), filter) || tickKey(event.id, r.company.id) in kept))
  // Refus dont la ligne n'est pas affichée (recherche, filtre, entreprise retirée, autre événement) : nommé au-dessus.
  const shown = new Set(visible.map((r) => tickKey(event.id, r.company.id)))
  const elsewhere = Object.values(failures).filter((f) => !shown.has(f.key))

  return (
    <div className="space-y-4 motion-safe:animate-fade-in">
      {!event.editable && <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">Lecture seule : cet événement n’est pas l’événement courant.</p>}
      {elsewhere.map((f) => (
        <FailureMessage key={f.key} failure={f} eventId={event.id} onClose={() => dismiss(f.key)} />
      ))}
      <p role="status" className="sr-only">
        {ticks.announcement}
      </p>

      {rows.length === 0 ? (
        <EmptyState icon={<HandshakeGlyph className="h-6 w-6" />} title="Aucune entreprise participante">
          <p className="text-sm text-slate-600">Les entreprises inscrites à l’événement apparaîtront ici.</p>
        </EmptyState>
      ) : (
        <>
          <label className="relative block">
            <span className="sr-only">Rechercher une entreprise</span>
            <SearchGlyph className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
            <input type="search" value={search} onChange={(e) => {
                setSearch(e.target.value)
                renew()
              }} placeholder="Rechercher une entreprise" className={`${field} pl-11`} />
          </label>
          <div role="group" aria-label="Filtrer les conventions" className="flex flex-wrap gap-2">
            {FILTERS.map(([value, label]) => {
              const active = value === filter
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(value)
                    renew()
                  }}
                  className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 sm:flex-none sm:gap-2 sm:px-3.5 sm:text-sm ${active ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'}`}
                >
                  {label}{' '}
                  <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${active ? 'bg-white/15' : 'bg-slate-100 text-slate-800'}`}>{counts[value]}</span>
                </button>
              )
            })}
          </div>
          {visible.length === 0 ? (
            <p role="status" className="py-8 text-center text-sm text-slate-600 [overflow-wrap:anywhere]">
              {emptyText(filter, search.trim())}
            </p>
          ) : (
            <ul aria-label="Entreprises" className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {visible.map((row) => {
                const key = tickKey(event.id, row.company.id)
                return (
                  <AgreementRow
                    key={key}
                    tick={key}
                    row={row}
                    today={today}
                    editable={event.editable}
                    pending={pending[key]}
                    failure={failures[key]}
                    confirming={row.agreement !== null && row.agreement.id === confirming}
                    onTick={() => change(row)}
                    onAskUntick={() => setConfirming(row.agreement?.id ?? null)}
                    onKeep={() => setConfirming(null)}
                    onDismiss={() => dismiss(key)}
                    onUntick={() => {
                      setConfirming(null)
                      change(row)
                      focusTick(row.withdrawn ? undefined : key) // une entreprise retirée quitte la liste
                    }}
                  />
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function emptyText(filter: AgreementFilter, search: string): string {
  if (search) return `Aucune entreprise ne correspond à « ${search} »${{ all: '', unsigned: ' parmi les non signées', signed: ' parmi les signées' }[filter]}.`
  return filter === 'unsigned' ? 'Toutes les conventions sont signées.' : 'Aucune convention signée pour le moment.'
}
