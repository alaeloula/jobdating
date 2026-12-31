import { useState } from 'react'
import { EmptyState, HandshakeGlyph, SearchGlyph } from '../companies/ui'
import { useEditingFlag } from '../lib/editing'
import AgreementRow from './AgreementRow'
import { matchesName, type AgreementEvent, type Row } from './api'
import FailureMessage from './FailureMessage'
import { focusTick } from './focus'
import { field } from './styles'
import { tickKey, type useTicks } from './useTicks'

export default function AgreementList({ event, rows, today, ticks }: { event: AgreementEvent; rows: Row[]; today: string; ticks: ReturnType<typeof useTicks> }) {
  const [search, setSearch] = useState('')
  /** Convention dont la suppression est demandée : son identifiant, donc jamais celle recochée entre-temps. */
  const [confirming, setConfirming] = useState<number | null>(null)
  const { pending, failures, toggle, dismiss } = ticks
  // Demande devenue impossible : oubliée, elle ne revient pas si l'événement redevient modifiable.
  if (confirming !== null && !(event.editable && rows.some((r) => r.agreement?.id === confirming))) setConfirming(null)
  // Pas de relecture automatique pendant une confirmation ni un enregistrement.
  useEditingFlag(Object.keys(pending).length > 0 || confirming !== null)

  const visible = rows.filter((r) => matchesName(r.company.name, search))
  // Refus dont la ligne n'est pas affichée (recherche, entreprise retirée, autre événement) : nommé au-dessus.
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
                setConfirming(null) // sa ligne peut disparaître : une demande invisible bloquerait l'actualisation
              }} placeholder="Rechercher une entreprise" className={`${field} pl-11`} />
          </label>
          {visible.length === 0 ? (
            <p role="status" className="py-8 text-center text-sm text-slate-600 [overflow-wrap:anywhere]">
              Aucune entreprise ne correspond à « {search.trim()} ».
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
                    onTick={() => toggle(event, row)}
                    onAskUntick={() => setConfirming(row.agreement?.id ?? null)}
                    onKeep={() => setConfirming(null)}
                    onDismiss={() => dismiss(key)}
                    onUntick={() => {
                      setConfirming(null)
                      toggle(event, row)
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
