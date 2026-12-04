import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'
import { useLocation } from 'react-router'
import CompanyLearnerSheet from './CompanyLearnerSheet'
import InterviewAction from './InterviewAction'
import { XGlyph } from './ui'

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Fenêtre modale de la fiche sur ordinateur (plan T-24 v1.1, décision 2 et § 3.3) : en-tête, contenu
 * défilant en deux colonnes, barre d'action fixe. Couche de la pile partagée : Échap et Tab traités
 * seulement quand elle est au-dessus (le plein écran du CV passe devant). Clic sur le fond : fermeture.
 * Le reste de la page devient inerte ; tout est rétabli à la fermeture ou au démontage, puis le focus
 * revient sur l'élément qui l'a ouverte.
 */
export default function CompanyLearnerDialog({ id, onClose, onGone, returnTo }: { id: number; onClose: () => void; onGone?: () => void; returnTo: HTMLElement | null }) {
  const box = useRef<HTMLDivElement>(null)
  // La liste est sous la fenêtre : son adresse (recherche, filtres, page) sert de retour après l'entretien.
  const location = useLocation()
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const host = box.current
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    const layer = pushLayer('fiche-apprenant')
    const escape = onLayerEscape(layer, () => closeRef.current())
    document.addEventListener('keydown', escape)
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      document.body.style.overflow = overflow
      others.forEach((el) => {
        el.inert = false
      })
      if (returnTo?.isConnected) returnTo.focus()
    }
  }, [returnTo])

  /** Tab et Maj+Tab restent dans la fenêtre (le plein écran du CV a son propre piège, hors de ce nœud). */
  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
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

  const titleId = `fiche-${id}-titre`
  return createPortal(
    <div
      ref={box}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm motion-safe:animate-fade-in sm:p-6"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapTab}
        className="flex max-h-[min(92vh,60rem)] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-slate-50 shadow-2xl ring-1 ring-black/5 motion-safe:animate-pop-in"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
          <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Fiche apprenant</p>
          <button
            type="button"
            data-autofocus
            aria-label="Fermer"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-200"
          >
            <XGlyph className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-5">
          <CompanyLearnerSheet id={id} titleId={titleId} layout="dialog" onGone={onGone} />
        </div>
        <div className="border-t border-slate-200 bg-white px-5 py-3">
          <InterviewAction key={id} learnerId={id} describedBy={`${titleId}-entretien`} listUrl={`${location.pathname}${location.search}`} />
        </div>
      </div>
    </div>,
    document.body,
  )
}
