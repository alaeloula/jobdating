/** Après l'affichage : la case du même événement si elle est utilisable, sinon le titre de la page. */
export function focusTick(key?: string): void {
  setTimeout(() => {
    const box = key === undefined ? null : document.querySelector<HTMLElement>(`[data-tick="${key}"]:not(:disabled)`)
    ;(box ?? document.querySelector<HTMLElement>('[data-agreements-title]'))?.focus()
  }, 0)
}
