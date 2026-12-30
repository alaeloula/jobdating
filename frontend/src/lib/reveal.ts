/** Une seule colonne (téléphone, petite tablette) : un formulaire ou un message peut s'ouvrir hors de l'écran. */
const narrow = () => !window.matchMedia?.('(min-width: 64rem)').matches

/*
 * À mettre en `ref` d'un élément avec `tabIndex={-1}` : l'élément qui vient d'apparaître est amené à l'écran
 * (T-49, E-04). Sans défilement sur ordinateur. Le focus suit, sinon Tab repartirait de la liste (revue, constat 5).
 */

/** Saisie en cours : une réponse tardive ne déplace ni l'écran ni le curseur (contre-revue T-49, constat 2). */
const typing = () => document.activeElement?.matches('input:not([type="checkbox"]), textarea, select') ?? false

/** Message : reçoit le focus seulement s'il est perdu (bouton utilisé disparu avec sa ligne ou sa confirmation). */
export function revealMessage(el: HTMLElement | null): void {
  if (!el || typing()) return
  if (narrow()) el.scrollIntoView?.({ block: 'center' })
  if (document.activeElement === null || document.activeElement === document.body) el.focus({ preventScroll: true })
}

/** Formulaire ouvert sous la liste. */
export function revealPanel(el: HTMLElement | null): void {
  if (!el || !narrow() || typing()) return
  el.scrollIntoView?.({ block: 'start' })
  el.focus({ preventScroll: true })
}
