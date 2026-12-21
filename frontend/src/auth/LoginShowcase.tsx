import type { CSSProperties } from 'react'
import { SHOWCASE_CSS } from './showcaseStyles'

/**
 * Panneau animé de la page de connexion (T-46, aperçus D + E choisis le 01/12) : symboles du métier qui
 * montent en fond, éditeur de code qui « tape » une rencontre apprenant / entreprise au premier plan.
 * Entièrement décoratif (`aria-hidden`) ; aucune dépendance ni minuterie : animations CSS dans
 * `showcaseStyles.ts` (classes `showcase-*`), coupées si l'appareil demande moins d'animations (état final affiché).
 */

type Token = { text: string; tone?: 'keyword' | 'string' | 'call' | 'comment' | 'plain' }

const TONE: Record<NonNullable<Token['tone']>, string> = {
  keyword: 'text-violet-300',
  string: 'text-emerald-300',
  call: 'text-sky-300',
  comment: 'text-emerald-400',
  plain: 'text-indigo-100',
}

/** Code fictif et générique (décision 6) : aucun nom réel. */
const LINES: Token[][] = [
  [{ text: 'const ', tone: 'keyword' }, { text: 'apprenant = ' }, { text: "'Full stack JS'", tone: 'string' }],
  [{ text: 'const ', tone: 'keyword' }, { text: 'entreprise = ' }, { text: "'Table B12'", tone: 'string' }],
  [{ text: 'await ', tone: 'keyword' }, { text: 'jobDating.' }, { text: 'rencontre', tone: 'call' }, { text: '(' }],
  [{ text: '  apprenant, entreprise)' }],
  [{ text: '// ✓ Entretien commencé', tone: 'comment' }],
]

/** Symboles du métier : répartition fixe (rendu identique d'un affichage à l'autre). */
const SYMBOLS = [
  { text: '</>', left: 6, top: 18, size: 1.6, tone: 'text-violet-300', duration: 14, delay: 0, turn: -12 },
  { text: '{ }', left: 18, top: 62, size: 1.3, tone: 'text-emerald-300', duration: 17, delay: 3, turn: 10 },
  { text: 'git', left: 30, top: 8, size: 1.05, tone: 'text-orange-300', duration: 12, delay: 6, turn: 0 },
  { text: '=>', left: 42, top: 78, size: 1.35, tone: 'text-sky-300', duration: 15, delay: 1.5, turn: 8 },
  { text: 'SQL', left: 54, top: 30, size: 1, tone: 'text-emerald-300', duration: 13, delay: 8, turn: -6 },
  { text: '( )', left: 66, top: 70, size: 1.4, tone: 'text-violet-300', duration: 18, delay: 4.5, turn: 14 },
  { text: 'npm', left: 78, top: 14, size: 0.95, tone: 'text-indigo-200', duration: 11, delay: 2, turn: 0 },
  { text: '[ ]', left: 88, top: 52, size: 1.3, tone: 'text-sky-300', duration: 16, delay: 7, turn: -10 },
  { text: 'API', left: 12, top: 88, size: 0.95, tone: 'text-orange-300', duration: 13, delay: 9.5, turn: 6 },
  { text: '#', left: 36, top: 44, size: 1.5, tone: 'text-indigo-200', duration: 19, delay: 5, turn: 20 },
  { text: '&&', left: 60, top: 92, size: 1.1, tone: 'text-violet-300', duration: 14, delay: 11, turn: -8 },
  { text: '01', left: 72, top: 36, size: 1, tone: 'text-emerald-300', duration: 12.5, delay: 10, turn: 0 },
  { text: '</>', left: 92, top: 84, size: 1.15, tone: 'text-sky-300', duration: 15.5, delay: 12.5, turn: 12 },
  { text: ';', left: 48, top: 58, size: 1.6, tone: 'text-orange-300', duration: 17.5, delay: 13, turn: -16 },
]

function CodeLine({ tokens, index }: { tokens: Token[]; index: number }) {
  const length = tokens.reduce((sum, token) => sum + [...token.text].length, 0)
  return (
    <div className="flex gap-4">
      <span className="w-4 shrink-0 text-right text-indigo-300/50 select-none">{index + 1}</span>
      <span
        className={`showcase-line showcase-line-${index + 1} inline-block overflow-hidden whitespace-pre`}
        style={{ '--w': `${length}ch`, '--steps': length } as CSSProperties}
      >
        {tokens.map((token, i) => (
          <span key={i} className={TONE[token.tone ?? 'plain']}>
            {token.text}
          </span>
        ))}
      </span>
    </div>
  )
}

function Editor({ compact }: { compact: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-slate-950/85 shadow-2xl shadow-indigo-950/60 ring-1 ring-white/10 backdrop-blur">
      <div className={`flex items-center gap-2 border-b border-white/10 ${compact ? 'px-3 py-1.5' : 'px-4 py-2.5'}`}>
        <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        <span className="ml-3 rounded-md bg-white/10 px-2 py-0.5 font-mono text-xs text-indigo-100">rencontre.ts</span>
        {!compact && <span className="ml-auto text-xs text-indigo-300/70">TypeScript</span>}
      </div>
      <div className={`font-mono text-indigo-100 ${compact ? 'px-3 py-2 text-[11px] leading-[17px]' : 'space-y-1 px-5 py-4 text-sm leading-6'}`}>
        {LINES.map((tokens, index) => (
          <CodeLine key={index} tokens={tokens} index={index} />
        ))}
        {/* Dernière rangée : curseur à gauche, badge de fin à droite, DANS le flux (revue T-46, constat 2 :
            le badge en position absolue recouvrait la ligne 5 dans le bandeau mobile). */}
        <div className="flex items-center gap-4">
          <span className="w-4 shrink-0" />
          <span className="showcase-caret inline-block h-4 w-2 bg-indigo-300" />
          <span className="showcase-done ml-auto">
            <span className={`inline-flex items-center gap-1.5 rounded-full bg-emerald-400 font-sans font-semibold text-emerald-950 shadow-lg shadow-emerald-900/40 ${compact ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'}`}>
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <path d="m4 10.5 4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Entretien commencé
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

function Backdrop({ travel }: { travel: string }) {
  return (
    <>
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_1px_1px,rgba(165,180,252,0.18)_1px,transparent_0)] [background-size:26px_26px]" />
      <div className="showcase-glow absolute -top-24 -left-20 -z-10 h-80 w-80 rounded-full bg-indigo-500/30 blur-3xl" />
      <div className="showcase-glow absolute -right-16 -bottom-24 -z-10 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl [animation-delay:-4s]" />
      <div className="absolute inset-0 -z-10 overflow-hidden">
        {SYMBOLS.map((symbol, i) => (
          <span
            key={i}
            className={`showcase-symbol absolute font-mono font-semibold ${symbol.tone}`}
            style={
              {
                left: `${symbol.left}%`,
                fontSize: `${symbol.size}rem`,
                '--top': `${symbol.top}%`,
                '--opacity': 0.45,
                '--duration': `${symbol.duration}s`,
                '--delay': `${symbol.delay}s`,
                '--turn': `${symbol.turn}deg`,
                '--travel': travel,
              } as CSSProperties
            }
          >
            {symbol.text}
          </span>
        ))}
      </div>
    </>
  )
}

const FEATURES = ['Profils et CV des apprenants', 'Entretiens du jour J', 'Suggestions ciblées']

/**
 * `bare` (bandeau mobile seulement) : réduit au titre quand un message est affiché au-dessus du formulaire
 * (contre-revue T-46, option A) ; l'éditeur reprend sa place dès que le message disparaît.
 */
export default function LoginShowcase({ compact = false, bare = false, className = '' }: { compact?: boolean; bare?: boolean; className?: string }) {
  if (compact) {
    return (
      <div aria-hidden="true" data-testid="login-showcase" className={`relative isolate overflow-hidden rounded-3xl bg-indigo-950 px-4 pt-3 text-white ${bare ? 'pb-3' : 'pb-4'} ${className}`}>
        <style>{SHOWCASE_CSS}</style>
        <Backdrop travel="16rem" />
        <p className={`text-sm font-semibold text-indigo-100 ${bare ? '' : 'mb-2'}`}>
          JobDating <span className="text-indigo-300">· YouCode</span>
        </p>
        {!bare && <Editor compact />}
      </div>
    )
  }

  return (
    <div aria-hidden="true" data-testid="login-showcase" className={`relative isolate min-h-screen flex-col justify-between gap-8 overflow-hidden bg-indigo-950 px-10 py-8 text-white xl:px-16 xl:py-10 ${className}`}>
      <style>{SHOWCASE_CSS}</style>
      <Backdrop travel="110vh" />

      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 font-mono text-lg font-bold text-indigo-100 ring-1 ring-white/15">&lt;/&gt;</span>
        <div>
          <p className="text-lg font-bold">JobDating</p>
          <p className="text-sm text-indigo-300">YouCode</p>
        </div>
      </div>

      <div className="max-w-xl">
        <p className="text-3xl leading-tight font-bold xl:text-4xl 2xl:text-5xl">
          Là où les talents du code
          <span className="block text-emerald-300">rencontrent les entreprises.</span>
        </p>
        <p className="mt-3 max-w-md text-base text-indigo-200 xl:text-lg">Une journée, des dizaines d’entretiens : retrouvez votre espace en un instant.</p>
        <div className="mt-6 xl:mt-8">
          <Editor compact={false} />
        </div>
      </div>

      <ul className="flex flex-wrap gap-2">
        {FEATURES.map((feature) => (
          <li key={feature} className="rounded-full bg-white/10 px-3 py-1 text-sm text-indigo-100 ring-1 ring-white/10">
            {feature}
          </li>
        ))}
      </ul>
    </div>
  )
}
