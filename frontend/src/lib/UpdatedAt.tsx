import { moroccoFormat } from './moroccoTime'

const clock = moroccoFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

/** « Mis à jour à hh:mm » d'après l'heure de la donnée AFFICHÉE ; jamais annoncé à chaque relecture. */
export default function UpdatedAt({ at, label = 'Mis à jour à' }: { at: number | undefined; label?: string }) {
  if (!at) return null
  return (
    <span aria-live="off" className="inline-flex items-center gap-1 text-xs text-slate-500">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
        <path d="M21 3v5h-5" />
      </svg>
      {label} {clock.format(at)}
    </span>
  )
}
