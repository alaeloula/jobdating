import { SparkGlyph } from '../companies/ui'
import type { LearnerCompany } from './companyFilters'

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('')
}

/** Couleur des initiales propre à chaque entreprise (stable : déduite de l'identifiant). */
const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-800',
  'bg-emerald-100 text-emerald-800',
  'bg-amber-100 text-amber-800',
  'bg-sky-100 text-sky-800',
  'bg-violet-100 text-violet-800',
  'bg-rose-100 text-rose-800',
]

function avatarTone(id: number): string {
  return AVATAR_TONES[Math.abs(id) % AVATAR_TONES.length]
}

/** Raison d'une suggestion (T-45) : seulement ce que l'apprenant a ET que l'entreprise recherche. */
function reasonText(reasons: { filiere: string | null; competences: string[] }): string {
  const parts: string[] = []
  if (reasons.filiere) parts.push(`Votre filière : ${reasons.filiere}`)
  if (reasons.competences.length > 0) parts.push(`${reasons.competences.length > 1 ? 'Vos compétences' : 'Votre compétence'} : ${reasons.competences.join(', ')}`)
  return parts.join(' · ')
}

/** Nombre d'entreprises suggérées, pour « dont X suggérée(s) pour vous ». */
export function SuggestedCount({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-800 ring-1 ring-red-200">
      <SparkGlyph className="h-3.5 w-3.5" />
      dont {count} suggérée{count > 1 ? 's' : ''} pour vous
    </span>
  )
}

function PinGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

function SuggestedBadge({ short = false }: { short?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
      <SparkGlyph className="h-3 w-3" />
      {short ? 'Suggérée' : 'Suggérée pour vous'}
    </span>
  )
}

/**
 * « Rencontrée » / « Pas encore rencontrée » (T-40b, DECISIONS 01/12) : même libellé dans les cartes, les lignes
 * de la vue Liste et « Ma journée », d'après le seul booléen `met` du serveur.
 */
export function MetBadge({ met }: { met: boolean }) {
  return met ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 12 5 5L20 7" />
      </svg>
      Rencontrée
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">Pas encore rencontrée</span>
  )
}

/**
 * Carte d'une entreprise présente (T-47, aperçu validé le 02/12) : initiales sur fond propre à l'entreprise,
 * nom, secteur en pastille, **emplacement en grand** (étage / table), et pour une entreprise suggérée : bandeau
 * et bordure rouges, badge et raison (T-45). Informations disponibles seulement (DECISIONS du 01/12, T-40).
 * Le nom est le premier paragraphe de la carte. Valeurs longues bornées à la carte.
 */
export function LearnerCompanyCard({ company }: { company: LearnerCompany }) {
  const hasPlace = Boolean(company.floor || company.table_label)
  return (
    <li
      className={`relative flex flex-col overflow-hidden rounded-2xl border bg-white p-4 shadow-sm transition motion-safe:hover:-translate-y-0.5 hover:shadow-md ${
        company.suggested ? 'border-red-300 ring-1 ring-red-100' : 'border-slate-200'
      }`}
    >
      {company.suggested && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-red-500" />}
      <div className="flex items-start justify-between gap-3">
        <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold ${avatarTone(company.id)}`}>
          {initials(company.name)}
        </span>
        <div className="flex flex-col items-end gap-1">
          {company.suggested && <SuggestedBadge />}
          <MetBadge met={company.met} />
        </div>
      </div>
      <p className="mt-3 min-w-0 break-words text-base font-bold text-slate-900 [overflow-wrap:anywhere]">{company.name}</p>
      <span
        className={`mt-1 inline-flex max-w-full self-start rounded-full px-2.5 py-0.5 text-xs font-semibold [overflow-wrap:anywhere] ${
          company.sector ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-100' : 'bg-slate-100 text-slate-600'
        }`}
      >
        {company.sector ?? 'Secteur non renseigné'}
      </span>

      {hasPlace ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-indigo-50/70 px-3 py-2.5 ring-1 ring-indigo-100">
          <PinGlyph className="h-5 w-5 shrink-0 text-indigo-600" />
          <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-1">
            <div className="min-w-0">
              <dt className="text-xs text-slate-600">Étage</dt>
              <dd className="text-lg leading-tight font-bold text-slate-900 [overflow-wrap:anywhere]">{company.floor || '—'}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-slate-600">Table</dt>
              <dd className="text-lg leading-tight font-bold text-slate-900 [overflow-wrap:anywhere]">{company.table_label || '—'}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-500 ring-1 ring-slate-100">
          <PinGlyph className="h-5 w-5 shrink-0 text-slate-400" />
          Emplacement à venir
        </p>
      )}

      {company.suggested && (
        <p className="mt-3 flex items-start gap-1.5 break-words text-sm text-red-800 [overflow-wrap:anywhere]">
          <SparkGlyph className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {/* `min-w-0` (contre-revue T-47) : sans lui, un mot très long ne rétrécit pas et la fin est coupée. */}
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{reasonText(company.reasons)}</span>
        </p>
      )}
    </li>
  )
}

/** Ligne compacte de la vue Liste (T-47) : mêmes informations, pour parcourir vite. Le nom est le premier paragraphe. */
export function LearnerCompanyRow({ company }: { company: LearnerCompany }) {
  const place = [company.floor ? `Étage ${company.floor}` : null, company.table_label].filter(Boolean).join(' · ')
  return (
    <li className={`flex items-center gap-3 px-4 py-3 ${company.suggested ? 'bg-red-50/60' : ''}`}>
      <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${avatarTone(company.id)}`}>
        {initials(company.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="min-w-0 break-words font-semibold text-slate-900 [overflow-wrap:anywhere]">{company.name}</p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
          <span className="[overflow-wrap:anywhere]">{company.sector ?? 'Secteur non renseigné'}</span>
          {company.suggested && <SuggestedBadge short />}
          <MetBadge met={company.met} />
        </div>
        {company.suggested && <p className="mt-0.5 break-words text-xs text-red-800 [overflow-wrap:anywhere]">{reasonText(company.reasons)}</p>}
      </div>
      {/* Colonne bornée (revue T-47, constat 1) : un emplacement long (50 caractères autorisés) passe à la
          ligne dans son tiers de ligne au lieu d'écraser le nom et la raison. */}
      <span className={`max-w-[35%] min-w-0 text-right text-sm font-semibold break-words [overflow-wrap:anywhere] ${place ? 'text-slate-900' : 'text-slate-500'}`}>{place || 'À venir'}</span>
    </li>
  )
}
