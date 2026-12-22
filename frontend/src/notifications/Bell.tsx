import { Link } from 'react-router'
import { BellIcon } from '../layout/icons'

/** Cloche et nombre de non lues (RG-NOT-02). `unread` inconnu ou en échec : aucun nombre, jamais un faux 0. */
export default function Bell({ unread, className = '' }: { unread: number | null; className?: string }) {
  const shown = unread !== null && unread > 0
  return (
    <Link
      to="/notifications"
      aria-label={shown ? `Notifications, ${unread} ${unread > 1 ? 'non lues' : 'non lue'}` : 'Notifications'}
      title="Notifications"
      className={`relative h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-indigo-600 ${className || 'flex'}`}
    >
      <BellIcon />
      {shown && (
        <span key={unread} aria-hidden="true" className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-5 text-white ring-2 ring-white motion-safe:animate-pop-in">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  )
}
