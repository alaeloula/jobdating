import { useCallback, useEffect, useRef, useState } from 'react'
import FormOverlay from '../agreements/FormOverlay'
import { primary, secondary } from '../agreements/styles'
import { AlertGlyph, Spinner } from '../companies/ui'
import { ApiError } from '../lib/api'
import { useEditingFlag } from '../lib/editing'
import { people } from '../notifications/api'
import { notifyTeam, previewNotify, type Attempt, type NotifyPreview } from './api'

const NOT_KEPT = 'Votre navigateur refuse de garder cet envoi en mémoire : rien n’a été envoyé. Autorisez les données de ce site, puis réessayez.'
export const UNCONFIRMED = 'Réponse du serveur non reçue : le message est peut-être déjà parti. Reprenez cet envoi : il ne partira qu’une seule fois.'
const OTHER_EVENT = 'La page affiche un autre événement que celui à vérifier : rien n’a été envoyé. Actualisez la page avant d’envoyer.'

interface Props {
  /** Envoi sans réponse, gardé par la page même après un rechargement : repris tel quel, sans nouvel aperçu. */
  pending: Attempt | null
  /** Garde l'envoi ; faux si le navigateur le refuse. */
  onStart: (attempt: Attempt) => boolean
  onSettled: () => void
  /** Nouvel envoi possible : jour J, et page de l'événement courant. Une reprise l'est toujours. */
  canStart: boolean
  /** Événement affiché par la page : un nouvel envoi ne peut pas en concerner un autre. */
  eventId: number | undefined
  onClose: () => void
  onSent: (count: number) => void
  /** Relit la page. */
  onRefresh: () => Promise<unknown>
}

/**
 * « Vérifier et prévenir l'équipe » (NOTIF-02, T-42) : nombres du moment, puis envoi du seuil et de l'événement
 * affichés. L'envoi est gardé AVANT la demande ; seule une réponse du serveur à son sujet l'efface.
 */
export default function NotifyDialog({ pending, onStart, onSettled, canStart, eventId, onClose, onSent, onRefresh }: Props) {
  const [preview, setPreview] = useState<NotifyPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'load' | 'send' | null>(null)
  const running = useRef(false)
  const alive = useRef(true)
  useEditingFlag(true)

  /** Une seule demande à la fois, même pour deux clics dans le même instant. */
  const run = useCallback(async (kind: 'load' | 'send', action: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(kind)
    setError(null)
    try {
      await action()
    } finally {
      running.current = false
      if (alive.current) setBusy(null)
    }
  }, [])

  const load = useCallback((reason: string | null = null) => run('load', async () => {
    try {
      const data = await previewNotify()
      if (!alive.current) return
      setPreview(data)
      setError(reason)
    } catch (failure) {
      if (alive.current) setError(failure instanceof ApiError ? failure.message : 'Une erreur est survenue. Réessayez.')
    }
  }), [run])
  const resuming = useRef(pending !== null)
  useEffect(() => {
    alive.current = true
    if (!resuming.current) void load()
    return () => {
      alive.current = false
    }
  }, [load])

  const send = async (attempt: Attempt, resumed: boolean) => {
    let changed: string | null = null
    await run('send', async () => {
      if (!resumed && !onStart(attempt)) return setError(NOT_KEPT)
      try {
        const count = await notifyTeam(attempt)
        // Réponse de succès illisible : envoi gardé, à reprendre.
        if (count === null) return
        onSettled()
        onSent(count)
      } catch (failure) {
        const status = failure instanceof ApiError ? failure.status : 0
        // Rien ne prouve que le message n'est pas parti : l'envoi reste gardé. Pour une reprise, seul un refus
        // métier (409) le prouve : le serveur cherche l'envoi avant de refuser.
        if (status === 0 || status >= 500) return
        const message = failure instanceof ApiError ? failure.message : UNCONFIRMED
        if (resumed && status !== 409) return setError(message)
        onSettled()
        setPreview(null)
        setError(message)
        void onRefresh()
        if (failure instanceof ApiError && failure.code === 'alert_changed') changed = message
      }
    })
    // Seuil ou événement changé : nouveaux nombres tout de suite, nouvelle confirmation obligatoire.
    if (changed !== null && canStart && alive.current) await load(changed)
  }

  const nobody = preview?.learners === 0
  const alone = preview?.recipients === 0
  const other = canStart && !pending && preview !== null && preview.event_id !== eventId
  const ready = canStart && !other && preview !== null && !nobody && !alone
  const many = (preview?.learners ?? 0) > 1
  const uncertain = pending !== null && busy !== 'send'
  const confirm = () => {
    if (pending) void send(pending, true)
    else if (preview) void send({ id: crypto.randomUUID(), event_id: preview.event_id, below: preview.below }, false)
  }
  return (
    <FormOverlay label="Prévenir l’équipe" onClose={() => { if (busy !== 'send') onClose() }}>
      <h2 tabIndex={-1} data-autofocus className="text-lg font-bold text-slate-900 outline-none">{pending && !preview ? 'Reprendre l’envoi ?' : 'Prévenir l’équipe ?'}</h2>
      <div className="mt-3 space-y-3 text-slate-700" aria-live="polite">
        {busy === 'load' && !preview && (
          <p role="status" className="flex items-center gap-2 text-sm text-slate-600">
            <Spinner className="h-5 w-5 text-indigo-600" />
            Vérification des apprenants…
          </p>
        )}
        {!other && nobody && <p>Aucun apprenant sous le seuil : il n’y a rien à envoyer.</p>}
        {!other && !nobody && preview && (
          <p>
            <span className="font-semibold text-slate-900">{preview.learners} {many ? 'apprenants' : 'apprenant'}</span>{' '}
            {preview.below === 1 ? (many ? 'n’ont encore aucun passage.' : 'n’a encore aucun passage.') : `${many ? 'ont' : 'a'} moins de ${preview.below} passages.`}
          </p>
        )}
        {!other && !nobody && alone && <p>Aucun autre compte administrateur ou CME à prévenir.</p>}
        {ready && <p>Le message sera envoyé à {people(preview.recipients)} (équipe CME et administrateur, sans vous).</p>}
        {(error || uncertain || other) && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
            <AlertGlyph className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{uncertain && error ? `${error} ${UNCONFIRMED}` : (error ?? (other ? OTHER_EVENT : UNCONFIRMED))}</span>
          </p>
        )}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" onClick={onClose} disabled={busy === 'send'} className={secondary}>{ready && !pending ? 'Annuler' : 'Fermer'}</button>
        {pending || ready ? (
          <button type="button" onClick={confirm} disabled={busy !== null} className={primary}>{busy === 'send' ? 'Envoi…' : pending ? 'Reprendre cet envoi' : 'Envoyer'}</button>
        ) : (
          canStart && busy === null && (other
            ? <button type="button" onClick={() => void run('load', async () => void (await onRefresh()))} className={primary}>Actualiser</button>
            : !preview && <button type="button" onClick={() => void load()} className={primary}>Réessayer</button>)
        )}
      </div>
    </FormOverlay>
  )
}
