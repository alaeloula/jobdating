import { useId, useRef, useState } from 'react'
import { SearchGlyph } from '../companies/ui'
import type { Account } from './api'

export interface PickerItem {
  id: number
  label: string
  hint?: string
  account: Account
}

const SHOWN = 8
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Compte désactivé depuis l'événement : choix permis, mais signalé (DECISIONS 28/12). */
export function AccountNotice({ account }: { account: Account }) {
  if (account === 'actif') return null
  return <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">{account === 'desactive' ? 'Compte désactivé' : 'Compte supprimé'}</span>
}

/** Choix d'une entreprise ou d'un apprenant inscrit : recherche, puis liste courte. */
export default function Picker({ label, items, value, onChange, error, empty, disabled }: { label: string; items: PickerItem[]; value: number | null; onChange: (id: number | null) => void; error?: string; empty: string; disabled?: boolean }) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const chosen = items.find((i) => i.id === value)
  const words = normalize(search).split(/\s+/).filter(Boolean)
  const found = items.filter((i) => words.every((w) => normalize(`${i.label} ${i.hint ?? ''}`).includes(w)))
  /** Le champ et le choix se remplacent : le focus suit. */
  const choose = (next: number | null) => {
    onChange(next)
    setSearch('')
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('input, button')?.focus())
  }

  return (
    <div ref={root}>
      <p id={`${id}-titre`} className="mb-1.5 text-sm font-semibold text-slate-800">
        {label}
      </p>
      {chosen ? (
        <div role="group" aria-labelledby={`${id}-titre`} className="flex items-center gap-3 rounded-xl border-2 border-indigo-500 bg-indigo-50 px-4 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900 wrap-anywhere">{chosen.label}</span>
            {chosen.hint && <span className="block text-xs text-slate-600">{chosen.hint}</span>}
            {chosen.account !== 'actif' && (
              <span className="mt-1 block">
                <AccountNotice account={chosen.account} />
              </span>
            )}
          </span>
          <button type="button" disabled={disabled} aria-label={`Changer : ${label}`} onClick={() => choose(null)} className="min-h-11 shrink-0 cursor-pointer rounded-lg px-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50">
            Changer
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-100">
          <div className="flex items-center gap-2 px-3">
            <SearchGlyph className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="search"
              aria-labelledby={`${id}-titre`}
              value={search}
              disabled={disabled}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher…"
              className="min-h-11 w-full bg-transparent text-sm outline-none pointer-coarse:text-base"
            />
          </div>
          <ul aria-label={`${label} : choix`} className="max-h-72 divide-y divide-slate-100 overflow-y-auto border-t border-slate-200">
            {found.slice(0, SHOWN).map((item) => (
              <li key={item.id}>
                <button type="button" disabled={disabled} onClick={() => choose(item.id)} className="flex min-h-11 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left hover:bg-indigo-50 focus-visible:bg-indigo-50 focus-visible:outline-none disabled:cursor-not-allowed">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 wrap-anywhere">{item.label}</span>
                    {item.hint && <span className="block text-xs text-slate-500">{item.hint}</span>}
                  </span>
                  <AccountNotice account={item.account} />
                </button>
              </li>
            ))}
          </ul>
          <p role="status" className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
            {found.length === 0 ? 'Aucun résultat.' : found.length > SHOWN ? `${SHOWN} affichés sur ${found.length} : précisez la recherche.` : `${found.length} résultat${found.length > 1 ? 's' : ''}`}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
