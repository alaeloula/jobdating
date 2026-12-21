import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertGlyph, CheckGlyph, SearchGlyph, XGlyph } from '../companies/ui'

export interface Choice {
  value: string
  label: string
  hint?: string
}

interface Props {
  label: string
  icon?: ReactNode
  /** Choix proposés ; `undefined` pendant le chargement. */
  choices: Choice[] | undefined
  selected: string[]
  onChange: (values: string[]) => void
  /** Texte quand rien n'est choisi (« toutes », « courant »…). */
  none: string
  /** Libellés connus des valeurs choisies (recherche d'apprenants : hors de la liste affichée). */
  known?: Choice[]
  search?: { value: string; onChange: (value: string) => void; placeholder: string }
  /** Filtre local des choix (listes complètes déjà chargées). */
  localSearch?: boolean
  error?: boolean
  onRetry?: () => void
}

/**
 * Choix multiple avec recherche (STAT-04, plan T-60 § 3). Chaque case cochée s'applique tout de suite
 * (RG-FIL-02). Une valeur choisie n'est JAMAIS retirée parce que sa liste ne charge pas ou ne la contient
 * pas : elle reste cochée, affichée « n° … » (le périmètre n'est jamais élargi en silence).
 */
export default function MultiSelect({ label, icon, choices, selected, onChange, none, known = [], search, localSearch = false, error = false, onRetry }: Props) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [open])

  const labels = new Map<string, string>()
  for (const c of [...known, ...(choices ?? [])]) labels.set(c.value, c.label)
  const labelOf = (value: string) => labels.get(value) ?? `n° ${value}`

  const term = filter.trim().toLocaleLowerCase('fr')
  const visible = (choices ?? []).filter((c) => !localSearch || !term || c.label.toLocaleLowerCase('fr').includes(term))
  // Valeurs choisies absentes de la liste affichée : toujours montrées en tête, cochées.
  const missing = selected.filter((v) => !visible.some((c) => c.value === v)).map((v): Choice => ({ value: v, label: labelOf(v) }))
  const toggle = (value: string) => onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])

  const active = selected.length > 0
  const summary = active ? `${labelOf(selected[0])}${selected.length > 1 ? ` +${selected.length - 1}` : ''}` : none

  return (
    <div ref={root} className="relative" onKeyDown={(e) => {
      if (e.key === 'Escape' && open) {
        e.stopPropagation()
        setOpen(false)
      }
    }}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex min-h-9 max-w-[18rem] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 ${
          active ? 'border-indigo-400 bg-indigo-50 text-indigo-900' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
        }`}
      >
        {icon}
        <span className="font-semibold">{label}</span>
        <span className={`truncate ${active ? '' : 'text-slate-500'}`}>: {summary}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={label}
          className="fixed inset-x-3 bottom-3 z-40 flex max-h-[70vh] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 motion-safe:animate-pop-in sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-full sm:mt-2 sm:max-h-96 sm:w-80"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold text-slate-900">{label}</p>
            <button type="button" aria-label="Fermer" onClick={() => setOpen(false)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
              <XGlyph className="h-4 w-4" />
            </button>
          </div>
          {(search || localSearch) && (
            <label className="mx-3 mt-3 flex items-center gap-2 rounded-xl border border-slate-300 px-3 focus-within:border-indigo-500 focus-within:ring-4 focus-within:ring-indigo-100">
              <SearchGlyph className="h-4 w-4 text-slate-400" />
              <span className="sr-only">Rechercher</span>
              <input
                autoFocus
                type="search"
                value={search ? search.value : filter}
                onChange={(e) => (search ? search.onChange(e.target.value) : setFilter(e.target.value))}
                placeholder={search?.placeholder ?? 'Rechercher'}
                className="min-h-10 w-full bg-transparent text-sm outline-none"
              />
            </label>
          )}
          <div className="flex-1 overflow-y-auto p-2">
            {error && (
              <div role="alert" className="m-1 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
                <AlertGlyph className="h-4 w-4 shrink-0" />
                <span>Liste indisponible. Votre sélection est conservée.</span>
                {onRetry && (
                  <button type="button" onClick={onRetry} className="cursor-pointer font-semibold underline">
                    Réessayer
                  </button>
                )}
              </div>
            )}
            {choices === undefined && !error && <p className="px-3 py-2 text-sm text-slate-500">Chargement…</p>}
            {[...missing, ...visible].map((c) => {
              const checked = selected.includes(c.value)
              return (
                <label key={c.value} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm ${checked ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700 hover:bg-slate-50'}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggle(c.value)} className="sr-only" />
                  <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${checked ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
                    {checked && <CheckGlyph className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.hint && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{c.hint}</span>}
                </label>
              )
            })}
            {choices !== undefined && visible.length === 0 && missing.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">Aucun résultat.</p>}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5">
            <button type="button" onClick={() => onChange([])} disabled={!active} className="cursor-pointer text-sm font-semibold text-indigo-700 disabled:cursor-default disabled:text-slate-300">
              Effacer
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-9 cursor-pointer rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700">
              Terminer
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
