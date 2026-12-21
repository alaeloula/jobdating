import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, useSyncExternalStore } from 'react'
import { HandshakeGlyph, PlusGlyph, SearchGlyph } from '../companies/ui'
import { ApiError, apiRequest, isStaleSession } from '../lib/api'
import { useEditingFlag } from '../lib/editing'
import AgreementForm from './AgreementForm'
import AgreementRow from './AgreementRow'
import FormOverlay from './FormOverlay'
import KeptDrafts from './KeptDrafts'
import { AGREEMENTS_KEY, matchesName, withAgreement, type Agreement, type Agreements } from './api'
import { blankDraft, clean, correctionFrom, draftOf, isDirty, type Draft, type Kept, type Problem } from './drafts'
import { field, primary } from './styles'

type ShownEvent = NonNullable<Agreements['event']>

/** `event` : celui de l'opération, nommé dans le message dès qu'un autre est affiché. */
export interface Notice {
  tone: 'ok' | 'error'
  text: string
  event?: { id: number; name: string }
}

const WIDE = '(min-width: 1024px)'
/** Opération en cours qui n'est pas l'envoi d'une saisie. */
const OTHER = -1
const failureOf = (error: unknown) => (error instanceof ApiError ? error : new ApiError(0, 'Une erreur est survenue. Réessayez.'))

function dirtyOf(event: ShownEvent, adding: Draft, detour: Draft | null): Kept[] {
  const place = { eventId: event.id, eventName: event.name }
  return [...(isDirty(adding) ? [{ ...place, draft: adding, detour: false }] : []), ...(detour && isDirty(detour) ? [{ ...place, draft: detour, detour: true }] : [])]
}

function useWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(WIDE)
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    () => window.matchMedia(WIDE).matches,
  )
}

/** Liste et formulaire. Reste monté quand l'événement affiché change : aucune saisie ne disparaît avec lui. */
export default function Workspace({ data, event, setNotice }: { data: Agreements; event: ShownEvent; setNotice: (notice: Notice | null) => void }) {
  const queryClient = useQueryClient()
  const wide = useWide()
  // « auto » : formulaire toujours visible sur ordinateur, ouvert par le bouton sur téléphone.
  const [panel, setPanel] = useState<'auto' | 'open' | 'closed'>('auto')
  const [adding, setAdding] = useState<Draft>(blankDraft)
  // Correction, ou recréation d'une convention supprimée entre-temps : passe devant l'ajout commencé, qui est gardé.
  const [detour, setDetour] = useState<Draft | null>(null)
  const [kept, setKept] = useState<Kept[]>([])
  const [problem, setProblem] = useState<Problem | null>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  /** Saisie en cours d'envoi (sa clé), autre opération, ou rien. */
  const [sending, setSending] = useState<number | null>(null)
  const lock = useRef(false)

  // Autre événement affiché : les saisies de l'ancien sont mises de côté ; celles du nouveau, s'il revient, reprises.
  const [shownEvent, setShownEvent] = useState(event)
  if (shownEvent.id !== event.id) {
    const back = kept.filter((k) => k.eventId === event.id)
    setShownEvent(event)
    setKept([...kept.filter((k) => k.eventId !== event.id), ...dirtyOf(shownEvent, adding, detour)])
    setAdding(back.find((k) => !k.detour)?.draft ?? blankDraft())
    setDetour(back.find((k) => k.detour)?.draft ?? null)
    setProblem(null)
    setRemoving(null)
    setSearch('')
    setPanel('auto')
  }

  const draft = detour ?? adding
  const busy = sending !== null
  const editable = event.editable
  const shown = editable && (panel === 'open' || (panel === 'auto' && wide))
  const beside = shown && wide
  useEditingFlag((shown && (isDirty(adding) || isDirty(draft))) || busy)
  const rows = data.data.filter((a) => matchesName(a.company.name, search))
  const label = draft.id !== null ? 'Corriger la convention' : 'Ajouter une convention'

  // Saisies sans formulaire où les reprendre ; jamais celle dont la réponse est attendue.
  const hidden = editable ? [] : dirtyOf(event, adding, detour)
  const unsaved = [...kept, ...hidden].filter((k) => k.draft.key !== sending)

  // Après l'affichage : le champ ou le titre visé existe alors, et n'est plus désactivé.
  const focusOn = (selector: string) => setTimeout(() => document.querySelector<HTMLElement>(selector)?.focus(), 0)
  const focusForm = () => focusOn('[data-autofocus]')
  const focusTitle = () => focusOn('[data-agreements-title]')

  const change = (patch: Partial<Draft>) => {
    // La relecture proposée après un refus porte sur ce qui a été envoyé : plus valable une fois la saisie modifiée.
    if (problem?.reload) setProblem(null)
    if (detour) setDetour({ ...detour, ...patch })
    else setAdding({ ...adding, ...patch })
  }
  /** Saisie terminée ou abandonnée, où qu'elle soit rangée. */
  const drop = (key: number) => {
    setAdding((d) => (d.key === key ? blankDraft() : d))
    setDetour((d) => (d?.key === key ? null : d))
    setKept((all) => all.filter((k) => k.draft.key !== key))
  }

  const openAdd = () => {
    setProblem(null)
    setNotice(null)
    setPanel('open')
    focusForm()
  }
  const openCorrection = (agreement: Agreement) => {
    setNotice(null)
    setRemoving(null)
    setPanel('open')
    focusForm()
    if (detour?.id === agreement.id) return
    if (detour && isDirty(detour)) {
      setProblem({ message: `Enregistrez ou annulez d’abord la saisie de ${detour.company_name}.`, fields: {} })
      return
    }
    setProblem(null)
    setDetour(draftOf(agreement))
  }
  /** « Annuler » : la saisie affichée est abandonnée ; l'ajout commencé avant elle revient. */
  const cancel = () => {
    setProblem(null)
    drop(draft.key)
    if (!wide) setPanel('closed')
  }
  /** Croix ou Échap : une correction est abandonnée, un ajout commencé est gardé. */
  const close = () => {
    if (lock.current) return
    setProblem(null)
    setDetour(null)
    setPanel('closed')
  }

  const reload = async (): Promise<Agreements | undefined> => {
    await queryClient.invalidateQueries({ queryKey: AGREEMENTS_KEY })
    const state = queryClient.getQueryState<Agreements>(AGREEMENTS_KEY)
    return state?.status === 'success' ? state.data : undefined
  }
  const store = async (update: (current: Agreements) => Agreements) => {
    // Une lecture partie avant l'écriture ne doit pas effacer son résultat ; une réponse tardive ne doit pas
    // entrer dans la liste d'un AUTRE événement, affiché depuis l'envoi.
    await queryClient.cancelQueries({ queryKey: AGREEMENTS_KEY })
    queryClient.setQueryData<Agreements>(AGREEMENTS_KEY, (current) => (current?.event?.id === event.id ? update(current) : current))
    void queryClient.invalidateQueries({ queryKey: AGREEMENTS_KEY })
  }
  const run = async (key: number, operation: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setSending(key)
    setNotice(null)
    try {
      await operation()
    } finally {
      lock.current = false
      setSending(null)
    }
  }
  const done = (sent: Draft, text: string) => {
    setNotice({ tone: 'ok', text, event })
    setProblem(null)
    drop(sent.key)
    if (sent.from !== undefined) drop(sent.from)
    setSearch('') // la convention enregistrée est toujours visible dans la liste
    if (wide) focusForm()
    else {
      setPanel('closed')
      focusTitle()
    }
  }

  type Body = { signed_on: string; remark: string | null }
  const save = () =>
    run(draft.key, async () => {
      const body: Body = { signed_on: draft.signed_on ?? data.default_date, remark: clean(draft.remark) }
      setProblem(null)
      try {
        const saved =
          draft.id === null
            ? await apiRequest<{ data: Agreement }>('/conventions', { method: 'POST', body: { event_id: event.id, company_id: draft.company_id, ...body } })
            : await apiRequest<{ data: Agreement }>(`/conventions/${draft.id}`, { method: 'PATCH', body: { revision: draft.revision, ...body } })
        await store((current) => withAgreement(current, saved.data))
        done(draft, `Convention de ${saved.data.company.name} ${draft.id === null ? 'ajoutée' : 'enregistrée'}.`)
      } catch (error) {
        if (isStaleSession(error)) return
        const failure = failureOf(error)
        if (queryClient.getQueryData<Agreements>(AGREEMENTS_KEY)?.event?.id !== event.id) {
          // Autre événement affiché depuis l'envoi : la saisie est mise de côté, son motif ne concerne pas ce formulaire.
          setNotice({ tone: 'error', text: failure.message, event })
          return
        }
        setProblem({ message: Object.values(failure.errors)[0]?.[0] ?? failure.message, fields: failure.errors })
        if (failure.status === 409 || failure.status === 404) settle(draft, failure, body, await reload())
        focusForm()
      }
    })

  /** Suite d'un refus, d'après la liste relue. Sans elle, motif et nouvelle lecture restent dans le formulaire. */
  const settle = (sent: Draft, failure: ApiError, body: Body, fresh: Agreements | undefined) => {
    if (!fresh) {
      setProblem({
        message: `${failure.message} La liste n’a pas pu être actualisée.`,
        fields: {},
        reload: () =>
          void run(OTHER, async () => {
            settle(sent, failure, body, await reload())
            focusForm()
          }),
      })
      return
    }
    if (fresh.event?.id !== event.id || !fresh.event.editable) {
      setProblem(null)
      // « Actualisez la page » (texte du serveur) ferait perdre la saisie mise de côté : la liste vient d'être relue.
      setNotice({ tone: 'error', text: failure.code === 'event_not_current' ? 'L’événement courant a changé. Votre saisie n’est pas enregistrée ; elle est gardée ci-dessous.' : failure.message, event })
      return
    }
    const current = fresh.data.find((a) => (sent.id === null ? a.company.id === sent.company_id : a.id === sent.id))
    // Réponse perdue lors d'un premier essai : ce qui a été envoyé est déjà enregistré.
    if (current && current.signed_on === body.signed_on && current.remark === body.remark) {
      done(sent, `Convention de ${current.company.name} déjà enregistrée.`)
      return
    }
    if (sent.id === null || current?.revision === sent.revision) {
      // Correction refusée sans changement (opération en cours) : motif seul, à réessayer. Ajoutée entre-temps : le formulaire relu propose de comparer et de corriger.
      setProblem({ message: failure.message, fields: {} })
    } else if (!current) {
      setDetour({ ...blankDraft(), company_id: sent.company_id, company_name: sent.company_name, signed_on: body.signed_on, remark: sent.remark, from: sent.from })
      setProblem({ message: 'Cette convention a été supprimée entre-temps. Enregistrez pour l’ajouter à nouveau.', fields: {} })
    } else {
      setDetour({ ...sent, revision: current.revision, base: { signed_on: current.signed_on, remark: current.remark } })
      setProblem({ message: 'Cette convention a été modifiée entre-temps. Votre saisie est conservée : comparez, puis enregistrez.', fields: {}, current })
    }
  }

  const remove = (agreement: Agreement) =>
    run(OTHER, async () => {
      try {
        await apiRequest(`/conventions/${agreement.id}`, { method: 'DELETE', body: { revision: agreement.revision } })
      } catch (error) {
        if (isStaleSession(error)) return
        const failure = failureOf(error)
        // 404 : déjà supprimée, le résultat voulu est atteint.
        if (failure.status !== 404) {
          if (failure.status === 409) {
            setRemoving(null)
            await reload()
          }
          setNotice({ tone: 'error', text: `${agreement.company.name} : ${failure.message}`, event })
          focusTitle()
          return
        }
      }
      await store((current) => ({ ...current, data: current.data.filter((a) => a.id !== agreement.id) }))
      setRemoving(null)
      if (detour?.id === agreement.id) {
        drop(detour.key)
        setProblem(null)
      }
      setNotice({ tone: 'ok', text: `Convention de ${agreement.company.name} supprimée.`, event })
      focusTitle()
    })

  const form = (
    <AgreementForm
      key={draft.key}
      data={data}
      draft={draft}
      problem={problem}
      busy={busy}
      change={change}
      onSubmit={() => void save()}
      onCancel={cancel}
      onClose={close}
      onCorrect={(agreement) => {
        setProblem(null)
        setDetour(correctionFrom(agreement, draft))
        focusForm()
      }}
      onTakeCurrent={(agreement) => {
        setDetour({ ...draftOf(agreement), from: draft.from })
        setProblem(null)
        focusForm()
      }}
    />
  )

  return (
    <div className="space-y-4 motion-safe:animate-fade-in">
      {!editable && <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700 ring-1 ring-slate-200">Lecture seule : cet événement n’est pas l’événement courant.</p>}
      <KeptDrafts
        kept={unsaved}
        onDrop={(key) => {
          drop(key)
          focusTitle()
        }}
      />

      <div className={`grid items-start gap-5 ${beside ? 'grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]'}`}>
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-3 text-xl font-bold text-slate-900">
              Conventions signées
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-sm font-bold text-indigo-700">{data.data.length}</span>
            </h2>
            {editable && !beside && (
              <button type="button" onClick={openAdd} className={`${primary} w-full sm:w-auto`}>
                <PlusGlyph className="h-4 w-4" />
                Ajouter une convention
              </button>
            )}
          </div>

          {data.data.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                <HandshakeGlyph className="h-7 w-7" />
              </span>
              <p className="mt-3 font-semibold text-slate-900">Aucune convention pour le moment</p>
              {editable && <p className="mt-1 text-sm text-slate-600">Ajoutez la première dès qu’une entreprise a signé.</p>}
            </div>
          ) : (
            <>
              <label className="relative mt-4 block">
                <span className="sr-only">Rechercher une entreprise</span>
                <SearchGlyph className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une entreprise" className={`${field} pl-11`} />
              </label>
              {rows.length === 0 && (
                <p role="status" className="py-8 text-center text-sm text-slate-600 [overflow-wrap:anywhere]">
                  Aucune convention signée ne correspond à « {search.trim()} ».
                </p>
              )}
              <ul aria-label="Conventions signées" className="mt-2 divide-y divide-slate-100">
                {rows.map((a) => (
                  <AgreementRow
                    key={a.id}
                    agreement={a}
                    today={data.today}
                    editable={editable}
                    active={detour?.id === a.id}
                    busy={busy}
                    confirming={removing === a.id}
                    onCorrect={() => openCorrection(a)}
                    onAskRemove={() => setRemoving(a.id)}
                    onKeep={() => setRemoving(null)}
                    onRemove={() => void remove(a)}
                  />
                ))}
              </ul>
            </>
          )}
        </div>

        {beside && (
          <div role="region" aria-label={label} className="sticky top-4 min-w-0 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            {form}
          </div>
        )}
      </div>
      {shown && !wide && (
        <FormOverlay label={label} onClose={close}>
          {form}
        </FormOverlay>
      )}
    </div>
  )
}
