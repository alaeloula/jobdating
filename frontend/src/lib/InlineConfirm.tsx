import { useEffect, useRef, type ReactNode } from 'react'
import { revealMessage } from './reveal'

/**
 * Confirmation affichée dans la page (T-49, E-04) : amenée à l'écran, focus sur « Annuler », rendu au bouton
 * d'origine après une annulation. Après une confirmation, le focus va au message du résultat (`revealMessage`).
 * Donner une `key` par demande : chaque ouverture repart de zéro.
 */
export default function InlineConfirm({
  label,
  confirmLabel,
  disabled = false,
  onConfirm,
  onCancel,
  children,
}: {
  label: string
  confirmLabel: string
  disabled?: boolean
  onConfirm: () => void
  onCancel: () => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const trigger = useRef<Element | null>(null)
  useEffect(() => {
    trigger.current ??= document.activeElement
    revealMessage(box.current)
    cancel.current?.focus()
  }, [])

  return (
    <div ref={box} role="alertdialog" aria-label={label} className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
      <p>{children}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={disabled} onClick={onConfirm} className="rounded-lg bg-amber-600 px-3 py-2 font-semibold text-white disabled:opacity-50">
          {confirmLabel}
        </button>
        <button
          ref={cancel}
          type="button"
          onClick={() => {
            onCancel()
            if (trigger.current instanceof HTMLElement) trigger.current.focus()
          }}
          className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50"
        >
          Annuler
        </button>
      </div>
    </div>
  )
}
