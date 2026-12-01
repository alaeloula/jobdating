import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../lib/api'
import { errorMessage } from './api'
import { createProgramItem, deleteProgramItem, updateProgramItem, useRefreshProgram, type ProgramItem } from './program'

const input = 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2'
const button = 'min-h-9 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50'

export const PROGRAM_NOTE = 'Le programme est affiché aux participants. Il n’intervient ni dans les passages ni dans les statistiques.'

/**
 * Liste du plus tôt au plus tard (ordre du serveur). Textes affichés tels quels. `renderAfter` place un
 * bloc (modification, confirmation) JUSTE SOUS la ligne concernée (revue du code T-15, constat 2).
 */
export function ProgramList({
  items,
  renderActions,
  renderAfter,
}: {
  items: ProgramItem[]
  renderActions?: (item: ProgramItem) => ReactNode
  renderAfter?: (item: ProgramItem) => ReactNode
}) {
  return (
    <ol className="divide-y divide-slate-100" aria-label="Programme de la journée">
      {items.map((item) => (
        <li key={item.id} className="py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <p className="shrink-0 font-mono text-sm font-semibold text-indigo-800 sm:w-32">
              {item.starts_at} – {item.ends_at}
            </p>
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold text-slate-900 [overflow-wrap:anywhere]">{item.label}</p>
              {(item.room || item.speakers) && (
                <p className="break-words text-sm text-slate-600 [overflow-wrap:anywhere]">
                  {[item.room ? `Salle : ${item.room}` : null, item.speakers ? `Intervenants : ${item.speakers}` : null].filter(Boolean).join(' · ')}
                </p>
              )}
              {item.description && <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-600 [overflow-wrap:anywhere]">{item.description}</p>}
            </div>
            {renderActions && <div className="flex shrink-0 gap-2">{renderActions(item)}</div>}
          </div>
          {renderAfter?.(item)}
        </li>
      ))}
    </ol>
  )
}

type Values = { starts_at: string; ends_at: string; label: string; room: string; speakers: string; description: string }
type Errors = Record<string, string[]>

const EMPTY: Values = { starts_at: '', ends_at: '', label: '', room: '', speakers: '', description: '' }

function valuesOf(item: ProgramItem): Values {
  return {
    starts_at: item.starts_at,
    ends_at: item.ends_at,
    label: item.label,
    room: item.room ?? '',
    speakers: item.speakers ?? '',
    description: item.description ?? '',
  }
}

/**
 * Gestion du programme d'UN événement (maquette admin-02). Le parent le monte avec `key={eventId}` :
 * changer d'événement remet à zéro formulaire, confirmation et messages (revue du plan, constat 3).
 * Le serveur applique toutes les règles (RG-PRG-01/02, archivage) ; l'écran les reflète.
 *
 * Focus (revue du code, constat 2) : à l'ouverture, il va dans le bloc ouvert (premier champ ou
 * confirmation), rendu sous la ligne ; à l'annulation ou après l'enregistrement, il revient au bouton
 * d'origine ; après une suppression, au bouton « Ajouter un créneau ».
 */
export function ProgramEditor({ eventId, items, editable }: { eventId: number; items: ProgramItem[]; editable: boolean }) {
  const refresh = useRefreshProgram()
  const [editing, setEditing] = useState<ProgramItem | 'new' | null>(null)
  const [values, setValues] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [message, setMessage] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<ProgramItem | null>(null)
  const [pending, setPending] = useState(false)
  const lock = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  /** Élément à focaliser après le prochain rendu (clé `data-focus-key`) et bouton d'origine du bloc ouvert. */
  const focusNext = useRef<string | null>(null)
  const returnTo = useRef<string | null>(null)

  // Effet sans dépendances : rejoué à chaque rendu. La demande reste en attente tant que la cible est absente
  // ou grisée (relecture en cours après une écriture : contre-revue du code, constat résiduel 1).
  useLayoutEffect(() => {
    const key = focusNext.current
    if (key === null) return
    const active = document.activeElement
    // L'utilisateur est allé ailleurs entre-temps : on ne lui reprend pas le curseur.
    if (active && active !== document.body && !root.current?.contains(active)) {
      focusNext.current = null
      return
    }
    const target = root.current?.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)
    if (target && !(target instanceof HTMLButtonElement && target.disabled)) {
      focusNext.current = null
      target.focus()
      target.scrollIntoView?.({ block: 'nearest' })
    }
  })

  const open = (target: ProgramItem | 'new') => {
    setEditing(target)
    setValues(target === 'new' ? EMPTY : valuesOf(target))
    setErrors({})
    setMessage(null)
    setNotice(null)
    setConfirmDelete(null)
    returnTo.current = target === 'new' ? 'add' : `edit-${target.id}`
    focusNext.current = 'form'
  }

  const askDelete = (item: ProgramItem) => {
    setEditing(null)
    setErrors({})
    setMessage(null)
    setNotice(null)
    setConfirmDelete(item)
    returnTo.current = `delete-${item.id}`
    focusNext.current = 'confirm'
  }

  /** Ferme le bloc ouvert et rend le focus à `focus` (par défaut : le bouton d'origine). */
  const closeAll = (focus: string | null = returnTo.current) => {
    setEditing(null)
    setConfirmDelete(null)
    setErrors({})
    setMessage(null)
    focusNext.current = focus
  }

  /** Une seule écriture à la fois ; une écriture réussie reste annoncée même si la relecture échoue. */
  const write = async (work: () => Promise<unknown>, success: string, focusAfter: string | null) => {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setErrors({})
    setMessage(null)
    setNotice(null)
    try {
      await work()
    } catch (err) {
      // Saisie conservée : l'utilisateur corrige (422 : champs ; 409 : archivé ou occupé ; 404 : supprimé ailleurs).
      // 404 / 409 : relecture du programme ET de l'événement (archivé ?), qui peut passer l'écran en lecture seule.
      if (err instanceof ApiError && Object.keys(err.errors).length > 0) setErrors(err.errors)
      else setMessage(errorMessage(err))
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) void refresh()
      lock.current = false
      setPending(false)
      return
    }
    closeAll(focusAfter)
    setNotice(success)
    await refresh()
    lock.current = false
    setPending(false)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const target = editing
    if (target === null) return
    const body = {
      starts_at: values.starts_at,
      ends_at: values.ends_at,
      label: values.label,
      room: values.room.trim() || null,
      speakers: values.speakers.trim() || null,
      description: values.description.trim() || null,
    }
    void write(
      () => (target === 'new' ? createProgramItem(eventId, body) : updateProgramItem(eventId, target.id, body)),
      target === 'new' ? 'Créneau ajouté.' : 'Créneau modifié.',
      returnTo.current,
    )
  }

  const errorBox = message && (
    <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </p>
  )

  const field = (name: keyof Values, label: string, type = 'text') => (
    <div>
      <label htmlFor={`program-${name}`} className="block text-sm font-semibold text-slate-700">
        {label}
      </label>
      {name === 'description' ? (
        <textarea
          id={`program-${name}`}
          rows={3}
          maxLength={1000}
          value={values[name]}
          aria-invalid={errors[name] ? true : undefined}
          onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
          className={input}
        />
      ) : (
        <input
          id={`program-${name}`}
          type={type}
          value={values[name]}
          data-focus-key={name === 'starts_at' ? 'form' : undefined}
          aria-invalid={errors[name] ? true : undefined}
          onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
          className={input}
        />
      )}
      {errors[name] && <p className="mt-1 break-words text-sm text-red-700 [overflow-wrap:anywhere]">{errors[name][0]}</p>}
    </div>
  )

  const form = (target: ProgramItem | 'new') => (
    <form
      onSubmit={submit}
      noValidate
      aria-label={target === 'new' ? 'Nouveau créneau' : 'Modifier le créneau'}
      className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
    >
      <h3 className="font-bold">{target === 'new' ? 'Nouveau créneau' : 'Modifier le créneau'}</h3>
      {errorBox}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('starts_at', 'Heure de début', 'time')}
        {field('ends_at', 'Heure de fin', 'time')}
      </div>
      {field('label', 'Libellé')}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('room', 'Salle (facultative)')}
        {field('speakers', 'Intervenants (facultatif)')}
      </div>
      {field('description', 'Description (facultative)')}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={button} onClick={() => closeAll()}>
          Annuler
        </button>
        <button type="submit" disabled={pending} className="min-h-9 cursor-pointer rounded-xl bg-indigo-600 px-4 font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
          {pending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  )

  const confirmation = (item: ProgramItem) => (
    <div
      role="alertdialog"
      aria-label="Confirmer la suppression du créneau"
      tabIndex={-1}
      data-focus-key="confirm"
      className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
    >
      <p className="break-words [overflow-wrap:anywhere]">
        Supprimer le créneau « {item.label} » ({item.starts_at} – {item.ends_at}) ?
      </p>
      {message && <div className="mt-2">{errorBox}</div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          className="min-h-9 cursor-pointer rounded-lg bg-red-700 px-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => void write(() => deleteProgramItem(eventId, item.id), 'Créneau supprimé.', 'add')}
        >
          Confirmer la suppression
        </button>
        <button type="button" className={button} disabled={pending} onClick={() => closeAll()}>
          Annuler
        </button>
      </div>
    </div>
  )

  // Un bloc ouvert n'existe qu'en mode gestion : si l'écran passe en lecture seule (archivé entre-temps,
  // revue du code, constat 1), le message du refus reste visible en tête.
  const blockOpen = editable && (editing !== null || confirmDelete !== null)

  return (
    <div ref={root} className="space-y-3">
      {notice && (
        <p role="status" className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
          {notice}
        </p>
      )}
      {!blockOpen && errorBox}

      {items.length === 0 ? (
        <p className="text-slate-600">Aucun créneau pour le moment.</p>
      ) : (
        <ProgramList
          items={items}
          renderActions={
            editable
              ? (item) => (
                  <>
                    <button type="button" className={button} disabled={pending} data-focus-key={`edit-${item.id}`} onClick={() => open(item)} aria-label={`Modifier ${item.label}`}>
                      Modifier
                    </button>
                    <button
                      type="button"
                      className={`${button} text-red-700`}
                      disabled={pending}
                      data-focus-key={`delete-${item.id}`}
                      onClick={() => askDelete(item)}
                      aria-label={`Supprimer ${item.label}`}
                    >
                      Supprimer
                    </button>
                  </>
                )
              : undefined
          }
          renderAfter={
            editable
              ? (item) => {
                  if (editing !== null && editing !== 'new' && editing.id === item.id) return form(editing)
                  if (confirmDelete?.id === item.id) return confirmation(confirmDelete)
                  return null
                }
              : undefined
          }
        />
      )}

      {editable && editing === 'new' && form('new')}

      {editable && editing !== 'new' && (
        <button type="button" className={button} disabled={pending} data-focus-key="add" onClick={() => open('new')}>
          + Ajouter un créneau
        </button>
      )}
    </div>
  )
}

interface ProgramQuery {
  data: { items: ProgramItem[]; event?: { archived: boolean } } | null | undefined
  isPending: boolean
  isError: boolean
  refetch: () => unknown
}

/**
 * Bloc « Programme de la journée » autour d'une requête : chargement, erreur complète OU dernières
 * informations signalées (exclusifs, comme T-45), puis gestion ou lecture seule. L'état « archivé » le plus
 * récent est celui renvoyé AVEC le programme (revue du code, constat 1).
 */
export function ProgramSection({ query, eventId, editable }: { query: ProgramQuery; eventId: number; editable: boolean }) {
  const archived = query.data?.event?.archived === true
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby={`program-title-${eventId}`}>
      <h2 id={`program-title-${eventId}`} className="text-lg font-bold">
        Programme de la journée
      </h2>
      <p className="mt-1 text-sm text-slate-600">{PROGRAM_NOTE}</p>
      {archived && <p className="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">Événement archivé : le programme est en lecture seule.</p>}
      <div className="mt-3">
        {query.isPending && <p className="text-slate-600">Chargement…</p>}
        {query.isError && !query.data && (
          <div>
            <p role="alert" className="text-red-800">
              Le programme n’a pas pu être chargé.
            </p>
            <button type="button" className={`${button} mt-2`} onClick={() => void query.refetch()}>
              Réessayer
            </button>
          </div>
        )}
        {query.isError && query.data && (
          <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <span>Actualisation impossible : vous voyez les dernières informations connues.</span>
            <button type="button" onClick={() => void query.refetch()} className="cursor-pointer font-semibold underline">
              Réessayer
            </button>
          </div>
        )}
        {query.data && <ProgramEditor key={eventId} eventId={eventId} items={query.data.items} editable={editable && !archived} />}
      </div>
    </section>
  )
}

/** Programme montré aux participants (« Ma journée », accueil entreprise) : lecture seule. */
export function ParticipantProgram({ items }: { items: ProgramItem[] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="participant-program-title">
      <h2 id="participant-program-title" className="text-lg font-bold">
        Programme de la journée
      </h2>
      {items.length === 0 ? <p className="mt-2 text-slate-600">Le programme sera bientôt publié.</p> : <ProgramList items={items} />}
    </section>
  )
}
