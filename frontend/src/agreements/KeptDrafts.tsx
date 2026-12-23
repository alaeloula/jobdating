import { AlertGlyph } from '../companies/ui'
import { formatDate } from './api'
import type { Kept } from './drafts'

/** Saisies refusées ou interrompues par un changement d'événement : lisibles et copiables jusqu'à leur effacement. */
export default function KeptDrafts({ kept, onDrop }: { kept: Kept[]; onDrop: (key: number) => void }) {
  return kept.map(({ eventName, draft }) => (
    <div key={draft.key} role="region" aria-label="Saisie non enregistrée" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 motion-safe:animate-pop-in [overflow-wrap:anywhere]">
      <p className="flex items-start gap-2 font-semibold">
        <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
        Saisie non enregistrée pour {eventName}
      </p>
      <p className="mt-1">
        {draft.company_name || 'Entreprise non choisie'}
        {draft.signed_on && ` · signée le ${formatDate(draft.signed_on)}`}
      </p>
      {draft.remark.trim() !== '' && <p className="mt-1 whitespace-pre-line">{draft.remark.trim()}</p>}
      <p className="mt-2 text-xs">Elle reviendra dans le formulaire si cet événement redevient l’événement courant pendant que cette page est ouverte.</p>
      <button type="button" onClick={() => onDrop(draft.key)} className="mt-2 min-h-10 cursor-pointer font-semibold underline underline-offset-2">
        Effacer cette saisie
      </button>
    </div>
  ))
}
