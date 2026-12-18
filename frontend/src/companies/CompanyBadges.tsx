import { useState } from 'react'
import type { CompanyRead } from './api'

/**
 * Logo en cercle (48 px) ; à défaut, ou si l'image ne se charge pas, initiales de l'entreprise
 * dans un cercle (contre-revue Codex T-11, constat 5). L'échec est mémorisé par adresse : une
 * nouvelle adresse retente le chargement.
 */
export function CompanyAvatar({ company }: { company: Pick<CompanyRead, 'id' | 'name' | 'has_logo'> }) {
  const src = `/api/v1/companies/${company.id}/logo`
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (company.has_logo && failedSrc !== src) {
    return (
      <img
        src={src}
        onError={() => setFailedSrc(src)}
        alt={`Logo de ${company.name}`}
        className="h-12 w-12 shrink-0 rounded-full border border-slate-200 bg-white object-contain p-1"
      />
    )
  }
  const initials = company.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('')
  return (
    <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-50 font-bold text-indigo-800">
      {initials}
    </span>
  )
}

/** Profils recherchés visibles directement dans la liste (filières en bleu, compétences en vert). */
export function ProfileBadges({ company }: { company: Pick<CompanyRead, 'name' | 'filieres' | 'competences'> }) {
  if (company.filieres.length === 0 && company.competences.length === 0) {
    return <p className="mt-1 text-xs text-slate-600">Aucun profil recherché</p>
  }
  return (
    <ul aria-label={`Profils recherchés par ${company.name}`} className="mt-1 flex flex-wrap gap-1">
      {company.filieres.map((f) => (
        <li key={`f-${f.id}`} className={`rounded-full px-2 py-0.5 text-xs ${f.active ? 'bg-indigo-50 text-indigo-800' : 'bg-slate-100 text-slate-600 line-through'}`}>
          {f.label}
        </li>
      ))}
      {company.competences.map((c) => (
        <li key={`c-${c.id}`} className={`rounded-full px-2 py-0.5 text-xs ${c.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600 line-through'}`}>
          {c.label}
        </li>
      ))}
    </ul>
  )
}

