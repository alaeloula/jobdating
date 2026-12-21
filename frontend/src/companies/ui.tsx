import type { ReactNode } from 'react'
import { avatarColor, initials } from './learnersApi'

/**
 * Éléments visuels de l'espace entreprise « Apprenants » (T-23 / T-24) : icônes SVG dessinées à la main
 * (aucune dépendance, décision du 19/11), avatar, badges, lignes de chargement. Icônes décoratives : le
 * texte voisin ou le libellé du bouton porte toujours le sens.
 */
type IconProps = { className?: string }

function Svg({ className = 'h-4 w-4', children }: IconProps & { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      {children}
    </svg>
  )
}

export const SearchGlyph = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
)
export const XGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </Svg>
)
export const ChevronGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="m9 18 6-6-6-6" />
  </Svg>
)
export const ArrowLeftGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </Svg>
)
export const FileGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 3H6v18h12V7z" />
    <path d="M14 3v4h4M9 13h6M9 17h4" />
  </Svg>
)
export const CheckGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
)
export const PencilGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
    <path d="m13.5 6.5 4 4" />
  </Svg>
)
export const TrashGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Svg>
)
/** Tracé repris de l'icône « handshake » de Lucide (licence ISC). */
export const HandshakeGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="m11 17 2 2a1 1 0 1 0 3-3" />
    <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
    <path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8" />
  </Svg>
)
export const MailGlyph = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </Svg>
)
export const CopyGlyph = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </Svg>
)
export const CapGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="m2 9 10-5 10 5-10 5z" />
    <path d="M6 11v5c3 2 9 2 12 0v-5" />
  </Svg>
)
export const UsersGlyph = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6" />
  </Svg>
)
export const PinGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" />
    <circle cx="12" cy="9" r="2.5" />
  </Svg>
)
export const CalendarGlyph = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M16 3v4M8 3v4M3 10h18" />
  </Svg>
)
export const PlayGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 4v16l13-8z" />
  </Svg>
)
export const SparkGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  </Svg>
)
export const GridGlyph = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </Svg>
)
export const ListGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </Svg>
)
export const ArrowRightGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14M13 5l7 7-7 7" />
  </Svg>
)
export const AlertGlyph = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16.5v.5" />
  </Svg>
)

export const PlusGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)
export const HistoryGlyph = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5M12 7v5l3 2" />
  </Svg>
)
export const ClockGlyph = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
)
export const ClipboardGlyph = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4h6v3H9zM9 12h6M9 16h4" />
  </Svg>
)

const SIZES = { sm: 'h-10 w-10 text-sm', md: 'h-12 w-12 text-base', lg: 'h-20 w-20 text-2xl' }

export function Avatar({ id, first, last, size = 'sm', square = false }: { id: number; first: string; last: string; size?: keyof typeof SIZES; square?: boolean }) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center font-bold text-white shadow-sm ring-2 ring-white ${square ? 'rounded-xl' : 'rounded-full'} ${SIZES[size]} ${avatarColor(id)}`}>
      {initials(first, last)}
    </span>
  )
}

export function CvBadge() {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
      <CheckGlyph className="h-3 w-3" />
      CV disponible
    </span>
  )
}

/** Rencontres de MON entreprise avec l'apprenant (T-30) : « Rencontré × n », n ≥ 1. */
export function MeetingBadge({ count }: { count: number }) {
  if (count < 1) return null
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 ring-1 ring-sky-200">
      <UsersGlyph className="h-3 w-3" />
      Rencontré × {count}
    </span>
  )
}

/** Lignes grisées animées pendant le premier chargement (au lieu d'un simple « Chargement… »). */
export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div role="status" aria-label="Chargement…" className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="h-10 w-10 shrink-0 rounded-full bg-slate-200 motion-safe:animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/3 rounded bg-slate-200 motion-safe:animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** État vide ou d'erreur : icône, titre, texte et action éventuelle. */
export function EmptyState({ icon, title, children, tone = 'neutral' }: { icon: ReactNode; title: string; children?: ReactNode; tone?: 'neutral' | 'error' }) {
  return (
    <div className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-10 text-center ${tone === 'error' ? 'border-red-200 bg-red-50/60' : 'border-slate-300 bg-white'}`}>
      <span className={`flex h-12 w-12 items-center justify-center rounded-full ${tone === 'error' ? 'bg-red-100 text-red-700' : 'bg-indigo-50 text-indigo-700'}`}>{icon}</span>
      <p className="font-semibold text-slate-900">{title}</p>
      {children}
    </div>
  )
}

/** Icône de chargement qui tourne (immobile si l'utilisateur demande moins d'animations). */
export function Spinner({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`motion-safe:animate-spin ${className}`}>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" className="opacity-20" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
