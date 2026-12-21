/**
 * Animations du panneau de la page de connexion (T-46) : décoratives. Elles ne s'appliquent que si
 * l'appareil ne demande pas « moins d'animations » ; sinon l'état final est affiché, immobile. Seulement
 * `transform`, `opacity` et la largeur des lignes tapées (en `steps()`). Cycle de l'éditeur : 12 s, chaque
 * ligne a sa fenêtre de frappe. Gardées ici (et non dans `index.css`) pour être injectées par le composant
 * et vérifiées par les tests.
 */
export const SHOWCASE_CSS = `
.showcase-line {
  width: var(--w);
}
.showcase-done {
  opacity: 1;
}
/* Symboles : répartis et immobiles par défaut ; partent du bas et montent quand l'animation est permise. */
.showcase-symbol {
  top: var(--top);
  opacity: var(--opacity);
}
@media (prefers-reduced-motion: no-preference) {
  .showcase-symbol {
    top: auto;
    bottom: -3rem;
    opacity: 0;
  }
  .showcase-line {
    animation-duration: 12s;
    animation-iteration-count: infinite;
    animation-timing-function: steps(var(--steps), end);
  }
  .showcase-line-1 { animation-name: showcase-type-1; }
  .showcase-line-2 { animation-name: showcase-type-2; }
  .showcase-line-3 { animation-name: showcase-type-3; }
  .showcase-line-4 { animation-name: showcase-type-4; }
  .showcase-line-5 { animation-name: showcase-type-5; }
  .showcase-done {
    animation: showcase-done 12s ease-out infinite;
  }
  .showcase-caret {
    animation: showcase-blink 1s step-end infinite;
  }
  .showcase-symbol {
    animation: showcase-float var(--duration) linear var(--delay) infinite;
  }
  .showcase-glow {
    animation: showcase-glow 9s ease-in-out infinite alternate;
  }
}
@keyframes showcase-type-1 { 0%, 3% { width: 0; } 13%, 90% { width: var(--w); } 95%, 100% { width: 0; } }
@keyframes showcase-type-2 { 0%, 16% { width: 0; } 26%, 90% { width: var(--w); } 95%, 100% { width: 0; } }
@keyframes showcase-type-3 { 0%, 30% { width: 0; } 39%, 90% { width: var(--w); } 95%, 100% { width: 0; } }
@keyframes showcase-type-4 { 0%, 42% { width: 0; } 51%, 90% { width: var(--w); } 95%, 100% { width: 0; } }
@keyframes showcase-type-5 { 0%, 55% { width: 0; } 64%, 90% { width: var(--w); } 95%, 100% { width: 0; } }
@keyframes showcase-done {
  0%, 66% { opacity: 0; transform: translateY(6px) scale(0.96); }
  71%, 90% { opacity: 1; transform: none; }
  95%, 100% { opacity: 0; transform: none; }
}
@keyframes showcase-blink { 50% { opacity: 0; } }
@keyframes showcase-float {
  0% { transform: translateY(0) rotate(0deg); opacity: 0; }
  12% { opacity: var(--opacity); }
  85% { opacity: var(--opacity); }
  100% { transform: translateY(calc(-1 * var(--travel))) rotate(var(--turn)); opacity: 0; }
}
@keyframes showcase-glow {
  from { transform: translate(0, 0) scale(1); }
  to { transform: translate(40px, -30px) scale(1.15); }
}
`
