import type { ReactNode } from 'react'
import type { ShownList } from './api'

/** Icônes des alertes, décoratives : le libellé porte le sens (aucune dépendance, décision du 19/11). */
function Svg({ children, className = 'h-5 w-5' }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      {children}
    </svg>
  )
}

const learner = <path d="M4 20c.6-3.6 3-5.5 6-5.5s5.4 1.9 6 5.5M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7" />
const PATHS: Record<ShownList, ReactNode> = {
  sans_passage: <>{learner}<path d="m17 6 4 4m0-4-4 4" /></>,
  peu_de_passages: <>{learner}<path d="M17 8h4" /></>,
  sous_seuil: <>{learner}<path d="M17 8h4" /></>,
  faiblement_evalues: <path d="M4 5v15h16M8 9l4 4 3-2 4 5m0-4v4h-4" />,
  souvent_non_adequats: <><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6m0-6-6 6" /></>,
  entreprises_a_relancer: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  entreprises_peu_actives: <path d="M4 21V5l8-2v18m0-12 8 2v10M2 21h20M7.5 8.5h1m-1 4h1m-1 4h1" />,
}

export const AlertListIcon = ({ list }: { list: ShownList }) => <Svg>{PATHS[list]}</Svg>

export const SettingsIcon = () => (
  <Svg className="h-4 w-4">
    <path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Svg>
)
