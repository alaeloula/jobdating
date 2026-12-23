import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import type { RoleName } from '../auth/types'
import FormOverlay from '../agreements/FormOverlay'
import { field, iconButton, primary, secondary } from '../agreements/styles'
import { AlertGlyph } from '../companies/ui'
import { CloseIcon } from '../layout/icons'
import { ApiError } from '../lib/api'
import { useEditingFlag } from '../lib/editing'
import { BODY_MAX, countRecipients, people, restoreFocus, ROLE_TARGETS, sendMessage, targetLabel, TITLE_MAX, TYPE_LABEL, useTargetOptions, type Confirmed, type Draft, type NotificationType, type TargetPayload } from './api'

const UNKNOWN = 'Réponse du serveur non reçue : le message est peut-être déjà parti. Réessayez : il ne sera envoyé qu’une seule fois.'
const EVENT_CHANGED = 'L’événement courant a changé : choisissez de nouveau les destinataires.'
const forEvent = (target: string) => target === 'event_learners' || target === 'event_participants'
const errorText = (error: unknown) => (error instanceof ApiError ? Object.values(error.errors)[0]?.[0] ?? error.message : 'Une erreur est survenue. Réessayez.')

/** Destinataires choisis par la page « Alertes » (T-42) : affichés, pas modifiables ici. */
export interface Audience {
  label: string
  target: TargetPayload
}

/**
 * Nouveau message (T-41) : saisie, puis confirmation avec le nombre de destinataires. L'entreprise écrit
 * seulement à l'équipe CME. Le brouillon appartient à la page : fermer la fenêtre ne le perd pas.
 */
export default function Compose({ role, audience, draft, setDraft, onClose, onSent }: { role: RoleName; audience?: Audience; draft: Draft; setDraft: Dispatch<SetStateAction<Draft>>; onClose: () => void; onSent: (count: number, kept: Draft | null) => void }) {
  const company = role === 'entreprise'
  const options = useTargetOptions(!company && !audience)
  const event = options.data?.event ?? null
  // Brouillon écrit pour un événement qui n'est plus l'événement courant : la cible est à choisir de nouveau.
  const stale = options.data !== undefined && forEvent(draft.target) && draft.event?.id !== event?.id
  const [confirm, setConfirm] = useState<Confirmed | null>(draft.unresolved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(draft.unresolved ? UNKNOWN : null)
  const select = useRef<HTMLSelectElement>(null)
  const running = useRef(false)
  // Changement d'étape : le focus suit le titre, jamais le bouton « Envoyer » (touche Entrée encore enfoncée).
  const title = useRef<HTMLHeadingElement>(null)
  const step = useRef(confirm !== null)
  const [resumed] = useState(confirm !== null)
  useEffect(() => {
    if (step.current === (confirm !== null)) return
    step.current = confirm !== null
    title.current?.focus()
  }, [confirm])
  useEditingFlag(true)

  const change = (part: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...part }))
    setError(null)
  }

  /** Une seule demande à la fois, même pour deux clics dans le même instant. */
  const run = async (action: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await action()
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  const target = (): TargetPayload | null => {
    if (audience) return audience.target
    if (company) return { target: 'role', target_role: 'cme' }
    if (draft.target.startsWith('role:')) return { target: 'role', target_role: draft.target.slice(5) as RoleName }
    if (draft.target === 'all') return { target: 'all' }
    if (draft.target === 'event_learners' || draft.target === 'event_participants') return draft.event && !stale ? { target: draft.target, event_id: draft.event.id } : null
    return null
  }

  const next = (e: FormEvent) => {
    e.preventDefault()
    const to = target()
    const message = { type: draft.type, title: draft.title.trim(), body: draft.body.trim() }
    if (!to) return setError(stale ? EVENT_CHANGED : 'Choisissez les destinataires.')
    if (message.title === '') return setError('Écrivez un titre.')
    if (message.body === '') return setError('Écrivez un message.')
    const known = draft.unresolved
    // Rien n'a changé depuis l'envoi sans réponse : on le reprend, sans recompter (la liste a pu changer depuis).
    if (known && JSON.stringify(known.message) === JSON.stringify({ ...to, ...message })) return resume(known)
    void run(async () => {
      try {
        const { count } = await countRecipients(to)
        if (count === 0) setError('Aucun destinataire pour ce choix.')
        else setConfirm({ message: { ...to, ...message }, event: to.event_id === undefined ? null : draft.event, count, label: audience?.label })
      } catch (failure) {
        refused(failure)
      }
    })
  }

  const resume = (known: Confirmed) => {
    setConfirm(known)
    setError(UNKNOWN)
  }

  /** Le formulaire contient-il autre chose que le message envoyé (envoi repris après une modification) ? */
  const edited = ({ message }: Confirmed) =>
    draft.type !== message.type || draft.title.trim() !== message.title || draft.body.trim() !== message.body
    || (audience ? JSON.stringify({ ...audience.target, type: message.type, title: message.title, body: message.body }) !== JSON.stringify(message) : !company && (draft.target !== (message.target === 'role' ? `role:${message.target_role}` : message.target) || draft.event?.id !== message.event_id))

  /** Refus du serveur : rien n'est envoyé ; retour au formulaire, saisie gardée. Événement changé : `stale` demande une nouvelle cible. */
  const refused = (failure: unknown) => {
    if (failure instanceof ApiError && failure.code === 'event_not_current') void options.refetch()
    setConfirm(null)
    setError(errorText(failure))
  }

  const send = () => {
    if (!confirm) return
    void run(async () => {
      try {
        const { data } = await sendMessage(draft.attemptId, confirm.message)
        onSent(data.recipients_count, edited(confirm) ? { ...draft, attemptId: crypto.randomUUID(), unresolved: null } : null)
      } catch (failure) {
        const status = failure instanceof ApiError ? failure.status : 0
        if (failure instanceof ApiError && failure.code === 'attempt_conflict') {
          setDraft((current) => ({ ...current, attemptId: crypto.randomUUID(), unresolved: null }))
          setError('Votre premier message est bien parti. Cette nouvelle version n’est pas envoyée : confirmez seulement si vous voulez l’envoyer aussi.')
        } else if (status === 0 || status >= 500) {
          setDraft((current) => ({ ...current, unresolved: confirm }))
          setError(UNKNOWN)
        } else {
          // Ces deux refus arrivent APRÈS la recherche de l'envoi déjà enregistré : ils prouvent qu'il n'existe pas.
          // Un texte refusé (422 sur le titre ou le message) arrive avant : l'envoi sans réponse reste à reprendre.
          const absent = failure instanceof ApiError && (failure.code === 'event_not_current' || failure.errors.target !== undefined)
          if (absent) setDraft((current) => ({ ...current, unresolved: null }))
          refused(failure)
        }
      }
    })
  }

  const close = () => {
    if (!busy) onClose()
  }
  const heading = company ? 'Écrire à l’équipe CME' : 'Nouveau message'

  return (
    <FormOverlay label={heading} onClose={close}>
      <div className="flex items-center justify-between gap-3">
        <h2 ref={title} tabIndex={-1} data-autofocus={resumed || undefined} className="text-lg font-bold text-slate-900 outline-none">{confirm ? (company ? 'Envoyer à l’équipe CME ?' : `Envoyer à ${people(confirm.count)} ?`) : heading}</h2>
        <button type="button" aria-label="Fermer" onClick={close} disabled={busy} className={iconButton}>
          <CloseIcon />
        </button>
      </div>

      {confirm ? (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-slate-600">
            Destinataires : <span className="font-semibold text-slate-900">{confirm.label ?? targetLabel(confirm.message.target, confirm.message.target_role)}</span>
            {confirm.event && ` (${confirm.event.name})`} · {people(confirm.count)}
          </p>
          <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
            <p className="text-sm text-slate-600">{TYPE_LABEL[confirm.message.type]}</p>
            <p className="mt-1 font-semibold text-slate-900 [overflow-wrap:anywhere]">{confirm.message.title}</p>
            <p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-line text-slate-700 [overflow-wrap:anywhere]">{confirm.message.body}</p>
          </div>
          <p className="text-sm text-slate-600">Un message envoyé ne peut pas être annulé.</p>
          <ErrorNote text={error} />
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => { setConfirm(null); setError(null) }} disabled={busy} className={secondary}>
              Modifier
            </button>
            <button type="button" onClick={send} disabled={busy} className={primary}>
              {busy ? 'Envoi…' : error ? 'Réessayer' : 'Envoyer'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={next} noValidate className="mt-4">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700">Type</legend>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(TYPE_LABEL) as NotificationType[]).map((type) => (
                  <label key={type} className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 has-checked:border-indigo-600 has-checked:bg-indigo-50 has-checked:text-indigo-800 has-focus-visible:ring-4 has-focus-visible:ring-indigo-200">
                    <input type="radio" name="type" value={type} checked={draft.type === type} onChange={() => change({ type })} className="sr-only" />
                    {TYPE_LABEL[type]}
                  </label>
                ))}
              </div>
            </fieldset>
            {audience && (
              <p className="rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-900 ring-1 ring-indigo-200">
                Destinataires : <span className="font-semibold">{audience.label}</span>. Liste relue au moment de l’envoi.
              </p>
            )}
            {!company && !audience && (
              <div>
                <label htmlFor="notification-target" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Destinataires
                </label>
                <select ref={select} id="notification-target" value={stale ? '' : draft.target} onChange={(e) => change({ target: e.target.value, event: forEvent(e.target.value) ? event : null })} className={`${field} min-h-11`}>
                  <option value="">Choisir…</option>
                  <optgroup label={event ? event.name : 'Événement courant'}>
                    <option value="event_learners" disabled={!event}>Apprenants inscrits à l’événement</option>
                    <option value="event_participants" disabled={!event}>Participants (entreprises et apprenants)</option>
                  </optgroup>
                  <optgroup label="Un rôle">
                    {ROLE_TARGETS.map(([name, label]) => (
                      <option key={name} value={`role:${name}`}>{label}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Tout le monde">
                    <option value="all">Tous les utilisateurs</option>
                  </optgroup>
                </select>
                {stale && <p className="mt-1.5 text-sm font-medium text-amber-800">{EVENT_CHANGED}</p>}
                {options.data && !event && <p className="mt-1.5 text-sm text-slate-600">Aucun événement courant : choisissez un rôle ou tous les utilisateurs.</p>}
                {options.isError && (
                  <p className="mt-1.5 text-sm text-red-800">
                    L’événement n’a pas pu être chargé.{' '}
                    <button type="button" onClick={(e) => { const used = e.currentTarget; void options.refetch().then((r) => { if (r.isSuccess) restoreFocus(used, select.current) }) }} className="cursor-pointer font-semibold underline underline-offset-2">Réessayer</button>
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor="notification-title" className="mb-1.5 block text-sm font-medium text-slate-700">Titre</label>
              <input id="notification-title" type="text" data-autofocus maxLength={TITLE_MAX} value={draft.title} onChange={(e) => change({ title: e.target.value })} className={`${field} min-h-11`} />
            </div>
            <div>
              <label htmlFor="notification-body" className="mb-1.5 block text-sm font-medium text-slate-700">Message</label>
              <textarea id="notification-body" rows={5} maxLength={BODY_MAX} value={draft.body} onChange={(e) => change({ body: e.target.value })} className={field} />
              <p className="mt-1 text-right text-xs tabular-nums text-slate-500">{draft.body.length} / {BODY_MAX}</p>
            </div>
            {draft.unresolved && (
              <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
                <p className="[overflow-wrap:anywhere]">Envoi sans réponse : « {draft.unresolved.message.title} ». Il est peut-être déjà parti.</p>
                <button type="button" onClick={() => draft.unresolved && resume(draft.unresolved)} className="mt-1 min-h-11 cursor-pointer font-semibold underline underline-offset-2">Reprendre cet envoi</button>
              </div>
            )}
            <ErrorNote text={error} />
            <button type="submit" disabled={busy} className={`${primary} w-full`}>
              {busy ? 'Vérification…' : 'Continuer'}
            </button>
          </fieldset>
        </form>
      )}
    </FormOverlay>
  )
}

function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
      <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{text}</span>
    </p>
  )
}
