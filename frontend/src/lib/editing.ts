import { useEffect } from 'react'

/**
 * Saisie en cours (plan T-62 v1.3, § 3.2) : l'actualisation automatique ne relit RIEN pendant une saisie
 * (DECISIONS 16/12). Vraie si le focus est dans un champ de saisie, ou si un composant a déclaré une édition
 * (`useEditingFlag`), y compris avant la première frappe et après la perte du focus.
 */
const flags = new Set<symbol>()
const listeners = new Set<() => void>()

/** Types de `input` qui ne sont pas une saisie de texte. */
const NOT_TYPING = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden'])

function focusedField(): boolean {
  const el = typeof document === 'undefined' ? null : document.activeElement
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el instanceof HTMLInputElement && !NOT_TYPING.has(el.type)
}

export function isEditing(): boolean {
  return flags.size > 0 || focusedField()
}

function notify(): void {
  listeners.forEach((listener) => listener())
}

let watchingFocus = false
/** Changements de focus : signalés APRÈS leur prise en compte (`activeElement` à jour). */
function watchFocus(): void {
  if (watchingFocus || typeof document === 'undefined') return
  watchingFocus = true
  const later = () => setTimeout(notify, 0)
  document.addEventListener('focusin', later)
  document.addEventListener('focusout', later)
}

/** Abonnement aux changements de l'état « saisie en cours ». */
export function onEditingChange(listener: () => void): () => void {
  watchFocus()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Déclare une édition tant que `active` est vrai (formulaire modifié, mode « Corriger » ouvert…). */
export function useEditingFlag(active: boolean): void {
  useEffect(() => {
    if (!active) return
    const flag = Symbol('édition')
    flags.add(flag)
    notify()
    return () => {
      flags.delete(flag)
      notify()
    }
  }, [active])
}
