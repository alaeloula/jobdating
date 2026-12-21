import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { onLayerEscape, pushLayer, removeLayer } from '../lib/modalLayers'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Téléphone et tablette : formulaire par-dessus la liste. Échap ferme ; un appui à côté ne ferme jamais. */
export default function FormOverlay({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const [returnTo] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null))
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const host = box.current
    const others = [...document.body.children].filter((el): el is HTMLElement => el !== host && el instanceof HTMLElement && !el.inert)
    others.forEach((el) => {
      el.inert = true
    })
    const layer = pushLayer('convention')
    const escape = onLayerEscape(layer, () => closeRef.current())
    document.addEventListener('keydown', escape)
    host?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      document.removeEventListener('keydown', escape)
      removeLayer(layer)
      others.forEach((el) => {
        el.inert = false
      })
      if (returnTo?.isConnected) returnTo.focus()
      else document.querySelector<HTMLElement>('[data-agreements-title]')?.focus()
    }
  }, [returnTo])

  const trapTab = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
    if (items.length === 0) return
    const [from, to] = e.shiftKey ? [items[0], items[items.length - 1]] : [items[items.length - 1], items[0]]
    if (document.activeElement !== from) return
    e.preventDefault()
    to.focus()
  }

  return createPortal(
    <div ref={box} className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-900/40 motion-safe:animate-fade-in sm:p-6">
      <div role="dialog" aria-modal="true" aria-label={label} onKeyDown={trapTab} className="min-h-full w-full min-w-0 bg-white p-5 shadow-2xl motion-safe:animate-pop-in sm:min-h-0 sm:max-w-lg sm:rounded-2xl sm:p-6">
        {children}
      </div>
    </div>,
    document.body,
  )
}
