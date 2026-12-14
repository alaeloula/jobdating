import { useEffect, useId, useRef, useState } from 'react'
import { ApiError } from '../lib/api'
import { downloadExport, EXPORT_MESSAGES } from './download'

export interface ExportOption {
  key: string
  label: string
  /** Précision courte (ex. « Détail des passages »). */
  hint?: string
  format: 'xlsx' | 'csv'
  /** Adresse de l'export, sous `/api/v1` (filtres de l'écran compris). */
  path: string
}

function DownloadGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
    </svg>
  )
}

function FileGlyph({ format, className }: { format: 'xlsx' | 'csv'; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold uppercase ${format === 'xlsx' ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'} ${className ?? ''}`}>
      {format}
    </span>
  )
}

/** Durée d'affichage de la confirmation « Fichier enregistré ». */
const SAVED_DELAY = 6000

function Spinner() {
  return <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />
}

/**
 * Bouton « Exporter » (plan T-61 v1.4, décisions 4 et 10). Une option : bouton simple ; plusieurs : menu.
 * Bouton occupé pendant la préparation ; erreur affichée sous le bouton ; filtres de l'écran jamais modifiés.
 * Aucune option (droits manquants) : rien n'est affiché.
 */
/**
 * `unavailable` : raison pour laquelle l'export est momentanément impossible (données affichées pas encore à jour
 * des filtres : revue du code T-61, constat 2 ; contre-revue, constat 1). Le fichier doit toujours correspondre à
 * ce qui est affiché. La raison est écrite sur une ligne RÉSERVÉE sous le bouton (ne recouvre rien), liée au bouton
 * pendant toute l'indisponibilité ; le bouton reste atteignable au clavier (contre-revues, constat 4).
 * `onSettled` : appelé après CHAQUE tentative, réussie ou non (l'erreur en paramètre) : un fichier refusé par le
 * navigateur a pu être préparé et tracé côté serveur, la page relit alors ce qui a pu changer (2e contre-revue,
 * constat 1) ; un refus 409 signale un événement courant changé (constat 2).
 */
export default function ExportMenu({ options, align = 'right', unavailable, onSettled }: {
  options: ExportOption[]
  align?: 'left' | 'right'
  unavailable?: string
  onSettled?: (error?: ApiError) => void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const reasonId = useId()

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  // Confirmation : retirée d'elle-même après quelques secondes (une erreur reste jusqu'à fermeture ou nouvel essai).
  useEffect(() => {
    if (saved === null) return
    const timer = setTimeout(() => setSaved(null), SAVED_DELAY)
    return () => clearTimeout(timer)
  }, [saved])

  if (options.length === 0) return null

  const run = async (option: ExportOption) => {
    setOpen(false)
    setBusy(true)
    setError(null)
    setSaved(null)
    let failure: ApiError | undefined
    try {
      setSaved(await downloadExport(option.path))
    } catch (e) {
      failure = e instanceof ApiError ? e : new ApiError(0, EXPORT_MESSAGES.failed)
      setError(failure.message)
    } finally {
      setBusy(false)
      onSettled?.(failure)
      trigger.current?.focus()
    }
  }

  const onMenuKey = (event: React.KeyboardEvent) => {
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length
      items[next]?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  const single = options.length === 1 ? options[0] : null
  const showReason = !busy && unavailable !== undefined

  return (
    <div ref={root} className={`relative inline-flex flex-col ${align === 'right' ? 'items-end' : 'items-start'}`}>
      <button
        ref={trigger}
        type="button"
        aria-busy={busy}
        aria-disabled={!busy && unavailable !== undefined ? true : undefined}
        aria-describedby={showReason ? reasonId : undefined}
        aria-haspopup={single ? undefined : 'menu'}
        aria-expanded={single ? undefined : open}
        aria-controls={single || !open ? undefined : menuId}
        onClick={() => {
          if (busy || unavailable !== undefined) return
          if (single) return void run(single)
          setError(null)
          setSaved(null)
          setOpen((v) => !v)
        }}
        className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm font-semibold shadow-sm transition ${
          busy ? 'cursor-wait border-slate-200 bg-slate-50 text-slate-500' : unavailable !== undefined ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400' : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50'
        }`}
      >
        {busy ? <Spinner /> : <DownloadGlyph className="h-4 w-4" />}
        {busy ? 'Préparation…' : single ? `Exporter (${single.format === 'xlsx' ? 'Excel' : 'CSV'})` : 'Exporter'}
        {!single && !busy && (
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}>
            <path fillRule="evenodd" d="M5.2 7.2a.75.75 0 0 1 1.06 0L10 10.94l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L5.2 8.26a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
        )}
      </button>

      {open && !single && unavailable === undefined && (
        <div
          id={menuId}
          role="menu"
          aria-label="Formats d’export"
          onKeyDown={onMenuKey}
          className={`absolute top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] origin-top rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5 motion-safe:animate-pop-in ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              role="menuitem"
              onClick={() => void run(option)}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-800 outline-none hover:bg-slate-50 focus-visible:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <FileGlyph format={option.format} />
              <span className="min-w-0">
                <span className="block font-semibold">{option.label}</span>
                {option.hint && <span className="block text-xs text-slate-500">{option.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Raison de l'indisponibilité, visible (téléphone, clavier) et lue avec le bouton. */}
      <p id={reasonId} className="mt-1 min-h-4 whitespace-nowrap text-xs leading-4 text-slate-500">
        {showReason ? unavailable : ''}
      </p>

      {/* Message flottant sous le bouton : ne déplace jamais la page. */}
      {(error || saved) && !open && (
        <div
          className={`absolute top-full z-20 mt-2 flex w-72 max-w-[calc(100vw-2rem)] items-start gap-2 rounded-xl border bg-white p-3 text-sm shadow-lg motion-safe:animate-pop-in ${
            error ? 'border-red-200 text-red-800' : 'border-emerald-200 text-emerald-800'
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {error ? (
            <p role="alert" className="min-w-0 flex-1">
              {error}
            </p>
          ) : (
            <p role="status" className="min-w-0 flex-1 break-words">
              Fichier enregistré : <span className="font-semibold">{saved}</span>
            </p>
          )}
          <button
            type="button"
            aria-label="Fermer le message"
            onClick={() => {
              setError(null)
              setSaved(null)
            }}
            className="-m-1 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-4 w-4">
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
