import { AlertGlyph } from '../companies/ui'
import { focusTick } from './focus'
import { failureText, type Failure } from './useTicks'

/** Refus d'une case, qui nomme toujours l'entreprise ; et l'événement si ce n'est plus celui affiché. */
export default function FailureMessage({ failure, eventId, onClose, className = '' }: { failure: Failure; eventId: number | undefined; onClose: () => void; className?: string }) {
  return (
    <div role="alert" className={`flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200 ${className}`}>
      <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {failure.eventId !== eventId && `${failure.eventName}, `}
        {failure.companyName} : {failureText(failure)}
      </span>
      <button
        type="button"
        aria-label={`Fermer le message de ${failure.companyName}`}
        onClick={() => {
          onClose()
          focusTick(failure.key)
        }}
        className="-my-2 min-h-10 shrink-0 cursor-pointer rounded-lg px-2 font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-200"
      >
        Fermer
      </button>
    </div>
  )
}
