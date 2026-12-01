/**
 * Pile des couches modales ouvertes (plan T-24 v1.1, § 3.3) : fenêtre de fiche, plein écran du CV…
 * Seule la couche du DESSUS traite Échap ; une couche inférieure ignore la touche tant qu'une autre
 * est ouverte au-dessus d'elle. Aucune dépendance.
 */
const stack: symbol[] = []

export function pushLayer(name: string): symbol {
  const layer = Symbol(name)
  stack.push(layer)
  return layer
}

export function removeLayer(layer: symbol): void {
  const index = stack.lastIndexOf(layer)
  if (index !== -1) stack.splice(index, 1)
}

export function isTopLayer(layer: symbol): boolean {
  return stack.length > 0 && stack[stack.length - 1] === layer
}

/**
 * Échap pour une couche : traité seulement si elle est au-dessus et si aucune autre couche ne l'a
 * déjà pris pendant le même appui (`defaultPrevented`).
 */
export function onLayerEscape(layer: symbol, close: () => void): (e: KeyboardEvent) => void {
  return (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !isTopLayer(layer)) return
    e.preventDefault()
    close()
  }
}
