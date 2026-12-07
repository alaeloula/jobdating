import { CheckGlyph, XGlyph } from './ui'

/** Message de retour d'un passage (voir `usePassageNotice`). */
export default function PassageNotice({ notice, onClose }: { notice: string | null; onClose: () => void }) {
  if (!notice) return null
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200 motion-safe:animate-fade-in">
      <CheckGlyph className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{notice}</span>
      <button type="button" onClick={onClose} aria-label="Fermer le message" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-emerald-800 hover:bg-emerald-100">
        <XGlyph className="h-4 w-4" />
      </button>
    </p>
  )
}
