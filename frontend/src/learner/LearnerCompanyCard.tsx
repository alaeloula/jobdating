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

/**
 * Carte d'une entreprise présente (maquettes apprenant-01 et 02) : initiales, nom, secteur, emplacement,
 * et pour une entreprise suggérée, badge rouge et raison (T-45). Informations disponibles seulement
 * (DECISIONS du 01/12, T-40). Valeurs longues bornées à la carte (revue du code T-45, constat 2).
 */
export function LearnerCompanyCard({ company }: { company: LearnerCompany }) {
  const place = [company.floor ? `Étage ${company.floor}` : null, company.table_label].filter(Boolean).join(' · ')
  return (
    <li className={`rounded-2xl border bg-white p-4 shadow-sm ${company.suggested ? 'border-red-200 ring-1 ring-red-100' : 'border-slate-200'}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-100 font-bold text-indigo-800">
          {initials(company.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="min-w-0 max-w-full break-words font-semibold text-slate-900 [overflow-wrap:anywhere]">{company.name}</p>
            {place && <span className="min-w-0 max-w-full rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold [overflow-wrap:anywhere]">{place}</span>}
          </div>
          <p className="break-words text-sm text-slate-600 [overflow-wrap:anywhere]">{company.sector ?? 'Secteur non renseigné'}</p>
          {company.suggested && (
            <div className="mt-2 space-y-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
                <SparkGlyph className="h-3 w-3" />
                Suggérée pour vous
              </span>
              <p className="break-words text-sm text-red-900 [overflow-wrap:anywhere]">{reasonText(company.reasons)}</p>
            </div>
          )}
        </div>
      </div>
    </li>
  )
}
