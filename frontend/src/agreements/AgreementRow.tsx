import { useId } from 'react'
import { CompanyAvatar } from '../companies/CompanyBadges'
import { Spinner } from '../companies/ui'
import InlineConfirm from '../lib/InlineConfirm'
import { formatMoment, type Row } from './api'
import FailureMessage from './FailureMessage'
import type { Failure } from './useTicks'

interface Props {
  /** Événement et entreprise : retrouve la case pour lui rendre le focus. */
  tick: string
  row: Row
  today: string
  editable: boolean
  /** Choix en cours d'enregistrement ; `undefined` sans attente. */
  pending: boolean | undefined
  failure: Failure | undefined
  confirming: boolean
  onTick: () => void
  onAskUntick: () => void
  onKeep: () => void
  onUntick: () => void
  onDismiss: () => void
}

/** Toute la ligne est la zone à toucher : la case est dans son étiquette. */
export default function AgreementRow({ tick, row, today, editable, pending, failure, confirming, onTick, onAskUntick, onKeep, onUntick, onDismiss }: Props) {
  const { company, agreement, withdrawn } = row
  const info = useId()
  const saving = pending !== undefined
  const checked = pending ?? agreement !== null

  return (
    <li aria-busy={saving} className={`transition-colors motion-safe:duration-300 ${checked ? 'bg-emerald-50/70' : 'bg-white'}`}>
      <label className={`flex min-h-16 items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 ${editable ? 'cursor-pointer' : ''} ${editable && !checked ? 'hover:bg-slate-50' : ''}`}>
        <input
          type="checkbox"
          data-tick={tick}
          aria-label={`Convention signée : ${company.name}`}
          aria-describedby={info}
          checked={checked}
          disabled={!editable}
          onChange={() => {
            // Attente : ni second envoi, ni case désactivée (le focus du clavier serait perdu).
            if (saving) return
            if (agreement) onAskUntick()
            else onTick()
          }}
          className="h-6 w-6 shrink-0 cursor-pointer rounded accent-emerald-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 disabled:cursor-not-allowed"
        />
        <CompanyAvatar company={company} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-bold text-slate-900">{company.name}</span>
            {withdrawn && <span className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Retirée de l’événement</span>}
          </span>
          <span id={info} className="flex shrink-0 items-center gap-2 text-sm text-slate-600 [overflow-wrap:anywhere] sm:max-w-[50%] sm:text-right">
            {saving ? (
              <>
                <Spinner className="h-4 w-4 shrink-0" />
                Enregistrement…
              </>
            ) : (
              agreement && (
                <span>
                  <span className="sr-only">Cochée par</span> {agreement.created_by}, <span className="whitespace-nowrap">{formatMoment(agreement.created_at, today)}</span>
                </span>
              )
            )}
          </span>
        </span>
      </label>
      {failure && !saving && <FailureMessage failure={failure} eventId={failure.eventId} onClose={onDismiss} className="mx-4 mb-3 sm:mx-6" />}
      {confirming && agreement && editable && !saving && (
        <div className="px-4 pb-4 motion-safe:animate-pop-in sm:px-6">
          <InlineConfirm label="Confirmer" confirmLabel="Décocher" onConfirm={onUntick} onCancel={onKeep}>
            Décocher la convention de <strong className="[overflow-wrap:anywhere]">{company.name}</strong> ?{withdrawn && ' Cette entreprise n’est plus inscrite : elle quittera la liste.'}
          </InlineConfirm>
        </div>
      )}
    </li>
  )
}
