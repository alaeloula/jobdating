import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'
import { XGlyph } from './ui'

/** Parties communes à l'écran d'entretien de l'entreprise (T-30 à T-32, T-67) et à la correction par l'administrateur (T-43). */

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Vraie fenêtre modale (revue du code T-31, constat 6) : reste de la page inerte, Tab et Maj+Tab gardés dans la
 * fenêtre, Échap = fermer, focus placé sur `data-autofocus` puis rendu à l'élément d'origine.
 */
export function Modal({ titleId, textId, alert = false, onClose, children }: { titleId: string; textId?: string; alert?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const host = box.current
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    // Couche de la pile commune (contre-revue du code T-31, constat 2) : seule la couche du dessus traite
    // Échap ; le plein écran du CV, en dessous, reste ouvert.
    const layer = pushLayer('fenetre-passage')
    const escape = onLayerEscape(layer, () => closeRef.current())
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      others.forEach((el) => {
        el.inert = false
      })
      if (origin?.isConnected) origin.focus()
    }
  }, [])
  const trap = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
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
  return createPortal(
    <div ref={box} className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4" onKeyDown={trap}>
      <div role={alert ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby={titleId} aria-describedby={textId} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Confirmation de départ (décision 12) : Échap = Rester. */
export function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <Modal titleId="quitter-titre" textId="quitter-texte" alert onClose={onStay}>
      <p id="quitter-titre" className="font-bold text-slate-900">
        Des choix ne sont pas encore sauvegardés.
      </p>
      <p id="quitter-texte" className="text-sm text-slate-600">
        Si vous quittez maintenant, ils seront perdus. La sauvegarde continue tant que vous restez sur l’écran.
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onLeave} className="min-h-10 cursor-pointer rounded-xl border border-slate-300 px-4 font-semibold text-slate-700 hover:bg-slate-50">
          Quitter quand même
        </button>
        <button type="button" data-autofocus onClick={onStay} className="min-h-10 cursor-pointer rounded-xl bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700">
          Rester
        </button>
      </div>
    </Modal>
  )
}

const TONES = {
  primary: 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700 focus-visible:ring-indigo-200',
  danger: 'bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-200',
  outlineDanger: 'border border-red-300 bg-white text-red-700 hover:bg-red-50 focus-visible:ring-red-100',
  neutral: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:ring-indigo-200',
} as const

export function ActionButton({ tone, disabled, onClick, children, grow = true, label, autoFocus }: { tone: keyof typeof TONES; disabled: boolean; onClick: () => void; children: ReactNode; grow?: boolean; label?: string; autoFocus?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      autoFocus={autoFocus}
      aria-label={label}
      className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 font-bold ${grow ? 'flex-1' : 'w-auto shrink-0'} transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 ${TONES[tone]}`}
    >
      {children}
    </button>
  )
}

/** Menu « … » de la barre du bas (T-67) : la seule action rare de l'écran, toujours suivie d'une confirmation. */
export function MoreActions({ disabled, autoFocus, onCancel }: { disabled: boolean; autoFocus: boolean; onCancel: () => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  // Une finalisation en cours ferme le menu : aucune annulation pendant l'envoi.
  if (open && disabled) setOpen(false)

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const onMenuKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label="Autres actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-12 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-5 w-5">
          <path d="M5.5 10a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm6 0a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Zm4.5 1.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
        </svg>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Autres actions"
          onKeyDown={onMenuKey}
          className="absolute bottom-full right-0 z-30 mb-2 w-56 origin-bottom-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5 motion-safe:animate-pop-in"
        >
          <button
            type="button"
            role="menuitem"
            onClick={onCancel}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-red-700 outline-none hover:bg-red-50 focus-visible:bg-red-50 focus-visible:ring-2 focus-visible:ring-red-400"
          >
            <XGlyph className="h-4 w-4" />
            Annuler ce passage
          </button>
        </div>
      )}
    </div>
  )
}
