import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { primary, secondary } from '../agreements/styles'
import { useMe } from '../auth/queries'
import { AlertGlyph, ArrowRightGlyph, CheckGlyph, EmptyState } from '../companies/ui'
import { addressFrom, EMPTY_STATE } from '../followups/api'
import { BellIcon } from '../layout/icons'
import { ApiError } from '../lib/api'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import { newDraft, people, restoreFocus, sentAt, targetLabel, TYPE_LABEL, useMarkRead, useReceived, useSent, useUnreadCount, type NotificationType, type ReceivedNotification, type SentMessage } from '../notifications/api'
import Compose from '../notifications/Compose'

const focusTitle = (used: Element | null) => restoreFocus(used, document.querySelector<HTMLElement>('[data-agreements-title]'))

const TYPE_STYLE: Record<NotificationType, string> = {
  annonce: 'bg-slate-100 text-slate-700 ring-slate-200',
  rappel: 'bg-amber-50 text-amber-800 ring-amber-200',
  alerte: 'bg-red-50 text-red-800 ring-red-200',
}

/** Notifications (NOTIF-01, T-41) : reçues pour tous ; envoi pour l'administrateur, la CME et l'entreprise. */
export default function NotificationsPage() {
  const { data: user } = useMe()
  const canSend = user?.permissions.includes('notifications.send') ?? false
  const staff = canSend && (user?.role === 'administrateur' || user?.role === 'cme')
  const [tab, setTab] = useState<'received' | 'sent'>('received')
  const showSent = staff && tab === 'sent'
  const received = useReceived()
  const sent = useSent(showSent)
  useAutoRefresh({ refresh: async () => outcomeOf([await (showSent ? sent : received).refetch()]), enabled: true })
  const [composing, setComposing] = useState(false)
  const [draft, setDraft] = useState(newDraft)
  const [notice, setNotice] = useState<string | null>(null)
  if (!user) return null

  const tabClass = (active: boolean) =>
    `min-h-11 cursor-pointer rounded-lg px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-indigo-600 ${active ? 'bg-white text-indigo-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 data-agreements-title tabIndex={-1} className="text-2xl font-bold text-slate-900 outline-none sm:text-3xl">
          Notifications
        </h1>
        {canSend && (
          <button type="button" onClick={() => { setNotice(null); setComposing(true) }} className={primary}>
            {staff ? 'Nouveau message' : 'Écrire à l’équipe CME'}
          </button>
        )}
      </header>
      {staff && (
        <div className="inline-flex gap-1 rounded-xl bg-slate-200/70 p-1">
          <button type="button" aria-pressed={!showSent} onClick={() => setTab('received')} className={tabClass(!showSent)}>Reçues</button>
          <button type="button" aria-pressed={showSent} onClick={() => setTab('sent')} className={tabClass(showSent)}>Envoyées</button>
        </div>
      )}
      {notice && (
        <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-emerald-200 motion-safe:animate-pop-in">
          <CheckGlyph className="h-4 w-4 shrink-0" />
          {notice}
        </p>
      )}
      {showSent ? (
        <List query={sent} label="Messages envoyés" empty="Aucun message envoyé" row={(m: SentMessage) => <SentRow key={m.id} message={m} />} />
      ) : (
        <Received query={received} />
      )}
      {composing && (
        <Compose
          role={user.role}
          draft={draft}
          setDraft={setDraft}
          onClose={() => setComposing(false)}
          onSent={(count, kept) => {
            setComposing(false)
            setDraft(kept ?? newDraft())
            setNotice(staff ? `Message envoyé à ${people(count)}.` : 'Message envoyé à l’équipe CME.')
            if (showSent) void sent.refetch()
          }}
        />
      )}
    </section>
  )
}

function Received({ query }: { query: ReturnType<typeof useReceived> }) {
  const mark = useMarkRead()
  const all = query.data?.pages.flatMap((page) => page.data) ?? []
  // Nombre de la cloche, sans nouvelle requête : compte aussi les plus anciennes, pas encore affichées.
  const count = useUnreadCount(false).data?.unread ?? 0
  const unread = all.some((n) => !n.read) || count > 0
  return (
    <div className="space-y-3">
      {unread && all.length > 0 && (
        <div className="flex justify-end">
          <button type="button" aria-disabled={mark.isPending} onClick={(e) => { const used = e.currentTarget; if (!mark.isPending) mark.mutate({ upTo: all[0].id }, { onSuccess: () => focusTitle(used) }) }} className={`${secondary} aria-disabled:opacity-50`}>
            Tout marquer comme lu
          </button>
        </div>
      )}
      {mark.isError && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          {mark.error instanceof ApiError ? mark.error.message : 'Une erreur est survenue. Réessayez.'}
        </p>
      )}
      <List query={query} label="Notifications reçues" empty="Aucune notification" row={(n: ReceivedNotification) => <ReceivedRow key={n.id} notification={n} pending={mark.isPending} onRead={(done) => { if (!mark.isPending) mark.mutate({ id: n.id }, { onSuccess: done }) }} />} />
    </div>
  )
}

interface ListQuery<T> {
  data?: { pages: { data: T[] }[] }
  isPending: boolean
  isError: boolean
  error: unknown
  hasNextPage: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  refetch: () => unknown
  fetchNextPage: () => unknown
}

function List<T>({ query, label, empty, row }: { query: ListQuery<T>; label: string; empty: string; row: (item: T) => ReactNode }) {
  const items = query.data?.pages.flatMap((page) => page.data)
  // Suite affichée : le focus va au premier message ajouté, le bouton utilisé ayant pu disparaître.
  const list = useRef<HTMLUListElement>(null)
  const from = useRef<number | null>(null)
  const shown = items?.length ?? 0
  useEffect(() => {
    if (from.current === null || shown <= from.current) return
    restoreFocus(document.querySelector('[data-older]'), list.current?.children[from.current] as HTMLElement | undefined)
    from.current = null
  }, [shown])
  const older = () => {
    from.current = shown
    void query.fetchNextPage()
  }
  const retry = () => {
    if (query.isFetchNextPageError) return older()
    focusTitle(document.activeElement)
    void query.refetch()
  }
  if (query.isPending) {
    return (
      <div role="status" aria-label="Chargement…" className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-slate-200/70 motion-safe:animate-pulse" />
        ))}
      </div>
    )
  }
  if (!items) {
    return (
      <EmptyState icon={<AlertGlyph className="h-6 w-6" />} title="Les messages n’ont pas pu être chargés." tone="error">
        <p role="alert" className="text-sm text-red-800">{query.error instanceof ApiError ? query.error.message : 'Une erreur est survenue. Réessayez.'}</p>
        <button type="button" onClick={retry} className={primary}>Réessayer</button>
      </EmptyState>
    )
  }
  return (
    <div className="space-y-3">
      {query.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertGlyph className="h-4 w-4 shrink-0" />
          <span>{query.isFetchNextPageError ? 'La suite n’a pas pu être chargée.' : 'Actualisation impossible : vous voyez la dernière liste chargée.'}</span>
          <button type="button" onClick={retry} className="cursor-pointer font-semibold underline underline-offset-2">Réessayer</button>
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState icon={<BellIcon className="h-6 w-6" />} title={empty} />
      ) : (
        <ul ref={list} aria-label={label} className="space-y-3">{items.map(row)}</ul>
      )}
      {query.hasNextPage && (
        <button type="button" data-older aria-disabled={query.isFetchingNextPage} onClick={() => { if (!query.isFetchingNextPage) older() }} className={`${secondary} w-full aria-disabled:opacity-50`}>
          {query.isFetchingNextPage ? 'Chargement…' : 'Afficher les messages plus anciens'}
        </button>
      )}
    </div>
  )
}

function TypeBadge({ type }: { type: NotificationType }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${TYPE_STYLE[type]}`}>{TYPE_LABEL[type]}</span>
}

/** Page ouverte par le bouton d'une alerte ou d'un rappel (T-42). */
function linkOf(n: ReceivedNotification): { to: string; label: string } | null {
  if (n.link === 'alerts') return { to: `/alertes?liste=sous_seuil${n.event_id === null ? '' : `&evenement=${n.event_id}`}`, label: 'Voir la liste' }
  if (n.link === 'follow_ups') return { to: `/suivi-passages${addressFrom({ ...EMPTY_STATE, event_ids: n.event_id === null ? [] : [String(n.event_id)], statuses: ['en_cours'] })}`, label: 'Ouvrir le suivi' }
  return null
}

function ReceivedRow({ notification: n, pending, onRead }: { notification: ReceivedNotification; pending: boolean; onRead: (done: () => void) => void }) {
  const card = useRef<HTMLLIElement>(null)
  const link = linkOf(n)
  return (
    <li ref={card} tabIndex={-1} className={`rounded-2xl border p-4 outline-none transition-colors focus-visible:ring-4 focus-visible:ring-indigo-200 sm:p-5 ${n.read ? 'border-slate-200 bg-white' : 'border-indigo-200 bg-indigo-50/70'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <TypeBadge type={n.type} />
        <span className="text-sm text-slate-600">{n.sender} · {sentAt(n.sent_at)}</span>
        {!n.read && <span className="ml-auto text-xs font-bold text-indigo-700">Non lue</span>}
      </div>
      <h2 className="mt-2 font-semibold text-slate-900 [overflow-wrap:anywhere]">{n.title}</h2>
      <p className="mt-1 whitespace-pre-line text-slate-700 [overflow-wrap:anywhere]">{n.body}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        {link && (
          <Link to={link.to} onClick={() => { if (!n.read) onRead(() => {}) }} className={`${primary} mt-3`}>
            {link.label}
            <ArrowRightGlyph className="h-4 w-4" />
          </Link>
        )}
        {!n.read && (
          <button type="button" aria-disabled={pending} onClick={(e) => { const used = e.currentTarget; onRead(() => restoreFocus(used, card.current)) }} aria-label={`Marquer comme lue : ${n.title}`} className="mt-1 min-h-11 cursor-pointer rounded-lg text-sm font-semibold text-indigo-700 underline underline-offset-2 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-indigo-600 aria-disabled:opacity-50">
            Marquer comme lue
          </button>
        )}
      </div>
    </li>
  )
}

function SentRow({ message: m }: { message: SentMessage }) {
  return (
    <li tabIndex={-1} className="rounded-2xl border border-slate-200 bg-white p-4 outline-none focus-visible:ring-4 focus-visible:ring-indigo-200 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <TypeBadge type={m.type} />
        <span className="text-sm text-slate-600">{m.sender} · {sentAt(m.sent_at)}</span>
      </div>
      <h2 className="mt-2 font-semibold text-slate-900 [overflow-wrap:anywhere]">{m.title}</h2>
      <p className="mt-1 whitespace-pre-line text-slate-700 [overflow-wrap:anywhere]">{m.body}</p>
      <p className="mt-2 text-sm text-slate-600">
        {targetLabel(m.target, m.target_role, m.target_list)} · {people(m.recipients_count)}
      </p>
    </li>
  )
}
