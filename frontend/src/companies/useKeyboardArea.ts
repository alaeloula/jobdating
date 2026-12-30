import { useEffect, type RefObject } from 'react'

/** Champs où l'on tape du texte : eux seuls ouvrent le clavier du téléphone. */
export const TEXT_FIELD = 'textarea, input:not([type="radio"])'
/** Hauteur visible (px) sous laquelle un clavier est ouvert, ou la fenêtre très basse. */
const LOW = 500
/** Place gardée en bas pour la barre d'actions et la navigation ; navigation seule quand la hauteur est basse. */
const BOTTOM_BARS = 140
const NAVIGATION = 76
/** Onglets « CV | Évaluation », fixes au-dessus de la décision hors saisie. */
const TABS = 52
const GAP = 8

/** Zone qui défile autour d'un élément : la colonne de la grille sur ordinateur, sinon la page. */
function scrollerOf(el: Element): Element {
  for (let parent = el.parentElement; parent; parent = parent.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent
  }
  return document.scrollingElement ?? document.documentElement
}

/** Colonne de la grille sur grand écran, même quand son contenu tient sans défiler ; sinon `null`. */
function columnOf(el: Element): Element | null {
  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent
  }
  return null
}

/** Amène un élément juste sous la décision, une fois celle-ci fixée en haut de sa zone (elle peut ne pas l'être encore). */
export function placeUnder(decision: HTMLElement | null, el: Element): void {
  if (!decision) return
  const scroller = scrollerOf(el)
  const zone = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top
  const fixedBottom = zone + (parseFloat(getComputedStyle(decision).top) || 0) + decision.offsetHeight
  scroller.scrollTop += el.getBoundingClientRect().top - fixedBottom - GAP
}

/**
 * Champ actif toujours visible entre la décision et le bas de la SURFACE VISIBLE (T-67, contre-revue 2, constats 2
 * et 5). Le clavier d'un téléphone réduit cette surface (`visualViewport`), pas la fenêtre : une règle CSS sur la
 * hauteur de la fenêtre ne le voit pas. Pendant une saisie, `<html>` porte :
 * - `--haut-visible` : décalage du haut de la surface visible, que suivent la décision et les onglets fixes ;
 * - `--haut-colonne` : même décalage, mesuré depuis le haut de la colonne de la grille (grand écran : la décision est
 *   fixée dans sa colonne, qu'une tablette couchée fait sortir par le haut, T-49, E-27) ; absente sans colonne ;
 * - `data-clavier` : place comptée (clavier du téléphone, ou fenêtre basse où le champ ne tient pas), les barres
 *   secondaires laissent la place. Une petite fenêtre d'ordinateur où le champ tient garde sa navigation.
 */
export function useKeyboardArea(root: RefObject<HTMLElement | null>, decision: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const viewport = window.visualViewport
    const grid = root.current
    if (!viewport || !grid) return
    const html = document.documentElement
    let frame = 0

    const active = (): HTMLElement | null => {
      const el = document.activeElement
      return el instanceof HTMLElement && el.matches(TEXT_FIELD) && grid.contains(el) ? el : null
    }
    // Hauteur sans l'effet d'un zoom avec les doigts.
    const isLow = () => viewport.height * viewport.scale < LOW
    /**
     * La décision suit le haut de la surface visible. Page déjà tout en haut : elle ne peut plus remonter, la
     * décision s'arrête alors au-dessus du champ, jamais par-dessus.
     */
    const pin = (field: HTMLElement) => {
      const column = columnOf(field)
      const name = column ? '--haut-colonne' : '--haut-visible'
      // Fenêtre devenue très basse pendant la saisie : la colonne ne défile plus, son décalage disparaît (revue T-49, constat 4).
      if (!column) html.style.removeProperty('--haut-colonne')
      const top = Math.max(0, viewport.offsetTop)
      if (column) html.style.setProperty('--haut-visible', `${top}px`)
      const offset = Math.max(0, top - (column?.getBoundingClientRect().top ?? 0))
      html.style.setProperty(name, `${offset}px`)
      if (offset === 0 || !decision.current || (column ?? scrollerOf(field)).scrollTop > 0) return
      const overlap = decision.current.getBoundingClientRect().bottom + GAP - field.getBoundingClientRect().top
      if (overlap > 0) html.style.setProperty(name, `${Math.max(0, offset - overlap)}px`)
    }
    /** Met à jour `<html>` ; vrai si les barres secondaires sont écartées. */
    const mark = (): boolean => {
      const field = active()
      const card = decision.current?.offsetHeight ?? 0
      const fits = field !== null && viewport.height - TABS - card - NAVIGATION >= field.offsetHeight + 2 * GAP
      const compact = field !== null && isLow() && (window.matchMedia('(pointer: coarse)').matches || !fits)
      html.toggleAttribute('data-clavier', compact)
      if (field) pin(field)
      else for (const name of ['--haut-visible', '--haut-colonne']) html.style.removeProperty(name)
      return compact
    }
    const place = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const compact = mark()
        const field = active()
        // Zoom avec les doigts : l'utilisateur choisit lui-même ce qu'il regarde.
        if (!field || viewport.scale > 1.01) return
        const box = field.getBoundingClientRect()
        const top = Math.max(decision.current?.getBoundingClientRect().bottom ?? 0, viewport.offsetTop)
        const reserved = compact ? 0 : isLow() ? NAVIGATION : BOTTOM_BARS
        if (box.top < top || box.bottom > viewport.offsetTop + viewport.height - reserved) {
          const column = columnOf(field)
          const offset = Math.max(0, viewport.offsetTop)
          html.style.setProperty('--haut-visible', `${offset}px`)
          if (column) html.style.setProperty('--haut-colonne', `${Math.max(0, offset - column.getBoundingClientRect().top)}px`)
          placeUnder(decision.current, field)
          pin(field)
        }
      })
    }
    // Souris sur un grand écran : le champ cliqué est déjà visible, la page ne bouge pas.
    const onFocusIn = () => (isLow() ? place() : void mark())
    // Quitté pour un autre champ : `focusin` suit ; sinon les barres reviennent.
    const onFocusOut = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => void mark())
    }
    // Tab : le navigateur montre le curseur sans tenir compte des parties fixes.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      if (active()) place()
      else (e.target as HTMLElement).scrollIntoView({ block: 'nearest' })
    }
    const onPan = () => void mark()

    viewport.addEventListener('resize', place)
    viewport.addEventListener('scroll', onPan)
    // La page qui défile déplace la colonne sans toucher à la surface visible.
    window.addEventListener('scroll', onPan, { passive: true })
    grid.addEventListener('focusin', onFocusIn)
    grid.addEventListener('focusout', onFocusOut)
    grid.addEventListener('keyup', onKeyUp)
    // Un message ajouté sous la décision (refus, resynchronisation) prend aussi de la place.
    const card = new ResizeObserver(place)
    if (decision.current) card.observe(decision.current)
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('resize', place)
      viewport.removeEventListener('scroll', onPan)
      window.removeEventListener('scroll', onPan)
      grid.removeEventListener('focusin', onFocusIn)
      grid.removeEventListener('focusout', onFocusOut)
      grid.removeEventListener('keyup', onKeyUp)
      card.disconnect()
      html.removeAttribute('data-clavier')
      html.style.removeProperty('--haut-visible')
      html.style.removeProperty('--haut-colonne')
    }
  }, [root, decision])
}
