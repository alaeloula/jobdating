import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useLogout, useMe } from '../auth/queries'
import type { CurrentUser, FlashLocationState, RoleName } from '../auth/types'
import { outcomeOf, useAutoRefresh } from '../lib/autoRefresh'
import { useUnreadCount } from '../notifications/api'
import Bell from '../notifications/Bell'
import { usePassagesSummary } from '../companies/myPassagesApi'
import { CompanyEventCard } from '../pages/CompanyHomePage'
import { CloseIcon, FileIcon, HomeIcon, ListIcon, LogoutIcon, MeetingsIcon, MenuIcon, SearchIcon, UserIcon } from './icons'

/** Permissions des liens de navigation (CDC 3.2). Le serveur reste seul juge des droits. */
const AUDIT_VIEW = 'audit.view'
const REFERENTIALS_MANAGE = 'referentials.manage'
const USERS_MANAGE = 'users.manage'
const LEARNERS_VIEW = 'learners.view'
const LEARNERS_IMPORT = 'learners.import'
const CV_UPLOAD = 'cv.upload'
const COMPANIES_PERMISSIONS = ['companies.manage', 'companies.profiles.manage']
const COMPANIES_VIEW = 'companies.view'
const EVENTS_MANAGE = 'events.manage'
const LOCATIONS_MANAGE = 'locations.manage'
const DASHBOARD_GLOBAL = 'dashboard.global'
const FOLLOW_UP_VIEW = 'follow_up.view'
const CONVENTIONS_MANAGE = 'conventions.manage'

export const LOGOUT_FAILED_MESSAGE =
  "La déconnexion a échoué : votre session est peut-être encore ouverte. Vérifiez votre connexion et réessayez."

interface NavItem {
  to: string
  label: string
  icon?: (props: { className?: string }) => ReactNode
  end?: boolean
  /** Barre latérale seulement (téléphone : bouton « Mon compte » de l'en-tête, T-33 décision 11). */
  desktopOnly?: boolean
  /** Pastille du nombre de passages « À évaluer » (T-33). */
  badge?: boolean
}

/**
 * Liens par rôle, dans l'ordre des maquettes (admin-01, entreprise-ordi-01, apprenant-01) et
 * avec leurs libellés. Seuls les écrans déjà développés apparaissent : chaque tâche ajoute le sien.
 */
function navItems(user: CurrentUser): NavItem[] {
  const can = (permission: string) => user.permissions.includes(permission)

  if (user.role === 'entreprise') {
    return [
      { to: user.home, label: 'Accueil', icon: HomeIcon, end: true },
      { to: '/entreprise/apprenants', label: 'Apprenants', icon: SearchIcon },
      { to: '/entreprise/passages', label: 'Mes passages', icon: ListIcon, badge: true },
      { to: '/profil', label: 'Profil entreprise', icon: UserIcon, desktopOnly: true },
    ]
  }
  if (user.role === 'apprenant') {
    return [
      { to: user.home, label: 'Ma journée', icon: HomeIcon, end: true },
      { to: '/ma-journee/entreprises', label: 'Entreprises', icon: ListIcon },
      // T-40b (JD-46) : « Mes passages », entre « Entreprises » et « Mon CV » (barre du bas, téléphone et ordinateur).
      { to: '/ma-journee/passages', label: 'Mes passages', icon: MeetingsIcon },
      { to: '/mon-cv', label: 'Mon CV', icon: FileIcon },
    ]
  }

  const items: NavItem[] = [{ to: user.home, label: 'Tableau de bord', end: true }]
  if (can(EVENTS_MANAGE)) items.push({ to: '/evenements', label: 'Événement et programme' })
  // Selon le RÔLE, pas `program.view` (que les cinq rôles ont) : revue du plan T-15, constat 1.
  if (user.role === 'cme' || user.role === 'direction') items.push({ to: '/programme', label: 'Programme de la journée' })
  // Direction : consultation (T-62), par le rôle ET `companies.view` (l'entreprise l'a pour sa propre fiche).
  if (COMPANIES_PERMISSIONS.some(can) || (user.role === 'direction' && can(COMPANIES_VIEW))) items.push({ to: '/entreprises', label: 'Entreprises participantes' })
  if (can(LOCATIONS_MANAGE)) items.push({ to: '/emplacements', label: 'Emplacements des entreprises' })
  if (can(LEARNERS_VIEW)) items.push({ to: '/apprenants', label: 'Apprenants', end: true })
  // Selon le RÔLE et la permission : administrateur, CME et Direction (lecture, T-62).
  if ((user.role === 'administrateur' || user.role === 'cme' || user.role === 'direction') && can(DASHBOARD_GLOBAL)) items.push({ to: '/statistiques', label: 'Statistiques' })
  if ((user.role === 'administrateur' || user.role === 'cme' || user.role === 'direction') && can(DASHBOARD_GLOBAL)) items.push({ to: '/alertes', label: 'Alertes' })
  if (can(FOLLOW_UP_VIEW)) items.push({ to: '/suivi-passages', label: 'Suivi des passages' })
  if (can(CONVENTIONS_MANAGE)) items.push({ to: '/conventions', label: 'Conventions' })
  if (can(CV_UPLOAD)) items.push({ to: '/cv', label: 'CV des apprenants' })
  if (can(LEARNERS_IMPORT)) items.push({ to: '/apprenants/import', label: 'Import des apprenants' })
  if (can(USERS_MANAGE)) items.push({ to: '/comptes', label: 'Comptes CME et Direction' })
  if (can(REFERENTIALS_MANAGE)) items.push({ to: '/referentiels', label: 'Référentiels' })
  if (can(AUDIT_VIEW)) items.push({ to: '/journal-audit', label: 'Journal d’audit' })
  return items
}

const SPACE_LABEL: Record<RoleName, string> = {
  administrateur: 'Administration',
  cme: 'Espace CME',
  direction: 'Espace Direction',
  entreprise: 'Espace entreprise',
  apprenant: 'Espace apprenant',
}

function displayName(user: CurrentUser): string {
  return `${user.first_name} ${user.last_name}`.trim()
}

function initials(user: CurrentUser): string {
  return displayName(user)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join('')
}

function Avatar({ user }: { user: CurrentUser }) {
  return (
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">
      {initials(user)}
    </span>
  )
}

function Brand({ user, onClick }: { user: CurrentUser; onClick?: () => void }) {
  return (
    <Link to={user.home} onClick={onClick} className="block rounded-lg focus-visible:outline-2 focus-visible:outline-indigo-600">
      <span className="block text-xl font-bold text-indigo-800">JobDating</span>
      <span className={`block text-sm ${user.role === 'administrateur' ? 'font-semibold text-indigo-800' : 'text-slate-600'}`}>
        {SPACE_LABEL[user.role]}
      </span>
    </Link>
  )
}

/** Mise en page commune des espaces connectés : navigation par rôle, identité, déconnexion. */
export default function AppLayout() {
  const { data: user } = useMe()
  // Pastille « À évaluer » (T-33) : résumé serveur ; inconnu ou en échec → aucune pastille (jamais un faux 0).
  const summary = usePassagesSummary(user?.role === 'entreprise')
  // Relecture en échec : l'ancien nombre n'est plus affiché (revue du code T-33, constat 2).
  const toEvaluate = summary.data?.state === 'open' && !summary.isError ? summary.data.counts.to_evaluate : null
  // Cloche (T-41) : un seul compteur relu toutes les 60 s pour tout l'écran ; en échec, aucun nombre.
  const notifications = useUnreadCount(user !== undefined && user !== null)
  useAutoRefresh({ refresh: async () => outcomeOf([await notifications.refetch()]), enabled: user !== undefined && user !== null })
  const unread = notifications.data && !notifications.isError ? notifications.data.unread : null
  const logout = useLogout()
  const location = useLocation()
  const flash = (location.state as FlashLocationState | null)?.flash
  // Menu mobile (☰) et menu du compte : refermés à chaque changement de page, retour par
  // l'historique compris (revue Codex navigation, constat 2 : plus de réouverture au retour).
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  // Écran d'entretien (T-31) : menu entreprise replié en icônes sur ordinateur, pour laisser le CV et la
  // grille côte à côte ; dépliable à la demande, sans effet sur les autres pages.
  const interview = location.pathname.startsWith('/entreprise/entretien/')
  const [menuExpanded, setMenuExpanded] = useState(false)
  const compact = interview && !menuExpanded
  const [shownPath, setShownPath] = useState(location.pathname)
  if (shownPath !== location.pathname) {
    setShownPath(location.pathname)
    setDrawerOpen(false)
    setAccountMenuOpen(false)
  }
  const drawerButton = useRef<HTMLButtonElement>(null)
  const accountButton = useRef<HTMLButtonElement>(null)

  // Après une déconnexion confirmée, l'utilisateur devient null et la garde de route
  // ramène à l'écran de connexion. En cas d'échec, on reste ici avec un message.
  // Échec : le menu ouvert est refermé pour que le message d'erreur reste lisible, et le focus
  // revient au bouton qui l'avait ouvert (revue Codex navigation, constat 1).
  const handleLogout = () =>
    logout.mutate(undefined, {
      onError: () => {
        if (drawerOpen) drawerButton.current?.focus()
        if (accountMenuOpen) accountButton.current?.focus()
        setDrawerOpen(false)
        setAccountMenuOpen(false)
      },
    })
  const logoutLabel = logout.isPending ? 'Déconnexion…' : 'Se déconnecter'

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      setDrawerOpen(false)
      setAccountMenuOpen(false)
    }
  }

  const messages = (
    <>
      {logout.isError && (
        <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-red-800">
          {LOGOUT_FAILED_MESSAGE}
        </p>
      )}
      {flash && (
        <p role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
          {flash}
        </p>
      )}
    </>
  )

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900">
        <main className="mx-auto max-w-5xl px-4 py-6">
          {messages}
          <Outlet />
        </main>
      </div>
    )
  }

  const items = navItems(user)

  // ------------------------------------------------ Apprenant : onglets en bas (apprenant-01)
  if (user.role === 'apprenant') {
    return (
      <div className="min-h-screen bg-slate-100 pb-20 text-slate-900" onKeyDown={closeOnEscape}>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
            <Brand user={user} />
            <div className="flex items-center gap-3">
              <Bell unread={unread} />
              <div className="relative">
                <button
                  type="button"
                  ref={accountButton}
                  aria-label="Menu du compte"
                  aria-expanded={accountMenuOpen}
                  aria-controls="menu-compte"
                  onClick={() => setAccountMenuOpen(!accountMenuOpen)}
                  className="rounded-full focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <Avatar user={user} />
                </button>
                {accountMenuOpen && (
                  <div id="menu-compte" className="absolute right-0 z-20 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                    <p className="px-3 py-2 text-sm font-semibold">{displayName(user)}</p>
                    <Link to="/profil" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100">
                      <UserIcon className="h-4 w-4" />
                      Mon profil
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={logout.isPending}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-60"
                    >
                      <LogoutIcon className="h-4 w-4" />
                      {logoutLabel}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-6">
          {messages}
          <Outlet />
        </main>
        <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white">
          <ul className="mx-auto flex max-w-3xl justify-around">
            {items.map((item) => (
              <li key={item.to} className="flex-1">
                <TabLink item={item} />
              </li>
            ))}
          </ul>
        </nav>
      </div>
    )
  }

  // ------------------------------------------------ Entreprise : barre latérale sur ordinateur
  // (entreprise-ordi-01), onglets en bas sur mobile (entreprise-01). Une seule navigation.
  if (user.role === 'entreprise') {
    return (
      <div className="min-h-screen bg-slate-100 pb-20 text-slate-900 md:flex md:pb-0">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <Brand user={user} />
          <div className="flex items-center gap-2">
            <Bell unread={unread} />
            <Link to="/profil" aria-label="Mon compte" title="Mon compte" className="rounded-xl bg-slate-100 p-3 text-slate-700 hover:bg-slate-200">
              <UserIcon />
            </Link>
            <button
              type="button"
              aria-label={logoutLabel}
              onClick={handleLogout}
              disabled={logout.isPending}
              className="rounded-xl bg-slate-100 p-3 text-slate-700 hover:bg-slate-200 disabled:opacity-60"
            >
              <LogoutIcon />
            </button>
          </div>
        </header>
        <aside
          className={`contents md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-white md:transition-[width] ${
            compact ? 'md:w-20 md:items-center md:px-2 md:py-5' : 'md:w-72 md:p-5'
          }`}
        >
          {interview && (
            <button
              type="button"
              onClick={() => setMenuExpanded((v) => !v)}
              aria-expanded={!compact}
              aria-label={compact ? 'Déplier le menu' : 'Replier le menu'}
              title={compact ? 'Déplier le menu' : 'Replier le menu'}
              className="hidden h-10 w-10 shrink-0 cursor-pointer items-center justify-center self-end rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 md:flex"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
          )}
          {compact && <Bell unread={unread} className="mt-3 hidden md:flex" />}
          <div className={compact ? 'hidden' : 'hidden md:block'}>
            <div className="flex items-start justify-between gap-3">
              <Brand user={user} />
              <Bell unread={unread} />
            </div>
            <CompanyEventCard />
          </div>
          {/* Clavier du téléphone ouvert pendant un entretien (`useKeyboardArea`) : la barre du bas laisse la place au champ. */}
          <nav
            aria-label="Navigation principale"
            className={`fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white max-md:in-data-clavier:hidden md:static md:border-0 md:bg-transparent ${compact ? 'md:mt-4' : 'md:mt-8'}`}
          >
            <ul className="flex justify-around md:flex-col md:gap-1">
              {items.map((item) => (
                <li key={item.to} className={item.desktopOnly ? 'hidden md:block' : 'flex-1 md:flex-none'}>
                  <EntrepriseLink item={item} compact={compact} badge={item.badge ? toEvaluate : null} />
                </li>
              ))}
            </ul>
          </nav>
          <div className={`mt-auto hidden items-center gap-3 border-t border-slate-200 pt-4 ${compact ? '' : 'md:flex'}`}>
            <Avatar user={user} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{displayName(user)}</p>
              <button type="button" onClick={handleLogout} disabled={logout.isPending} className="text-sm text-indigo-700 underline hover:text-indigo-900 disabled:opacity-60">
                {logoutLabel}
              </button>
            </div>
          </div>
        </aside>
        <main className={`min-w-0 flex-1 px-4 md:px-8 ${interview ? 'py-4' : 'py-6'}`}>
          <div className={interview ? 'mx-auto max-w-[110rem]' : 'mx-auto max-w-5xl'}>
            {messages}
            <Outlet />
          </div>
        </main>
      </div>
    )
  }

  // ------------------------------------------------ Administrateur, CME, Direction : barre
  // latérale (admin-01) ; sur mobile, elle s'ouvre par le bouton ☰.
  const closeDrawer = () => setDrawerOpen(false)
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 md:flex" onKeyDown={closeOnEscape}>
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
        <Brand user={user} />
        <div className="flex items-center gap-2">
          <Bell unread={unread} />
          <button
            type="button"
            ref={drawerButton}
            aria-label="Ouvrir le menu"
            aria-expanded={drawerOpen}
            aria-controls="barre-laterale"
            onClick={() => setDrawerOpen(true)}
            className="rounded-xl bg-slate-100 p-3 text-slate-700 hover:bg-slate-200"
          >
            <MenuIcon />
          </button>
        </div>
      </header>
      {drawerOpen && <div aria-hidden="true" className="fixed inset-0 z-20 bg-slate-900/40 md:hidden" onClick={closeDrawer} />}
      <aside
        id="barre-laterale"
        className={`fixed inset-y-0 left-0 z-30 flex w-72 flex-col border-r border-slate-200 bg-white p-5 transition-transform md:sticky md:top-0 md:h-screen md:shrink-0 md:translate-x-0 md:visible ${
          drawerOpen ? 'translate-x-0' : 'max-md:invisible -translate-x-full'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <Brand user={user} onClick={closeDrawer} />
          <Bell unread={unread} className="hidden md:flex" />
          <button type="button" aria-label="Fermer le menu" onClick={closeDrawer} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden">
            <CloseIcon />
          </button>
        </div>
        <nav aria-label="Navigation principale" className="mt-8 flex-1 overflow-y-auto">
          <ul className="flex flex-col gap-1">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={closeDrawer}
                  className={({ isActive }) =>
                    `block rounded-xl px-4 py-3 font-medium ${isActive ? 'bg-indigo-50 text-indigo-800' : 'text-slate-700 hover:bg-slate-100'}`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-4 border-t border-slate-200 pt-4">
          <p className="font-semibold">{displayName(user)}</p>
          <p className="text-sm text-slate-600">{user.role_label}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link to="/profil" onClick={closeDrawer} className="text-indigo-700 underline hover:text-indigo-900">
              Mon profil
            </Link>
            <button type="button" onClick={handleLogout} disabled={logout.isPending} className="text-indigo-700 underline hover:text-indigo-900 disabled:opacity-60">
              {logoutLabel}
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto max-w-5xl">
          {messages}
          <Outlet />
        </div>
      </main>
    </div>
  )
}

/** Onglet en bas d'écran : icône au-dessus du libellé (apprenant-01, entreprise-01). */
function TabLink({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        // T-40b : 4 onglets ; libellés sur une ligne à 375 px (police réduite sous 400 px seulement).
        `flex flex-col items-center gap-1 whitespace-nowrap px-1 py-3 text-xs font-medium min-[400px]:px-2 min-[400px]:text-sm ${isActive ? 'text-indigo-700' : 'text-slate-600 hover:text-slate-900'}`
      }
    >
      {Icon && <Icon className="h-6 w-6" />}
      {item.label}
    </NavLink>
  )
}

/** Lien entreprise : onglet sur mobile, ligne avec icône dans la barre latérale sur ordinateur. */
function EntrepriseLink({ item, compact = false, badge = null }: { item: NavItem; compact?: boolean; badge?: number | null }) {
  const Icon = item.icon
  const shown = badge !== null && badge > 0
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={compact ? item.label : undefined}
      className={({ isActive }) =>
        `flex flex-col items-center gap-1 px-2 py-3 text-sm font-medium md:flex-row md:gap-3 md:rounded-xl md:text-base ${compact ? 'md:justify-center md:px-3' : 'md:px-4'} ${
          isActive ? 'text-indigo-700 md:bg-indigo-50' : 'text-slate-600 hover:text-slate-900 md:hover:bg-slate-100'
        }`
      }
    >
      <span className="relative">
        {Icon && <Icon className="h-6 w-6 md:h-5 md:w-5" />}
        {/* Téléphone : nombre posé sur l'icône ; menu replié : simple point. */}
        {shown && (
          <span aria-hidden="true" className={`absolute -right-2.5 -top-1.5 min-w-5 rounded-full bg-amber-500 px-1 text-center text-[11px] font-bold leading-5 text-white ring-2 ring-white ${compact ? 'md:-right-1 md:-top-1 md:h-2.5 md:w-2.5 md:min-w-0 md:p-0 md:text-[0px]' : 'md:hidden'}`}>
            {badge}
          </span>
        )}
      </span>
      <span className={compact ? 'md:sr-only' : 'md:flex-1'}>{item.label}</span>
      {shown && (
        <>
          <span aria-hidden="true" className={`hidden rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 ${compact ? '' : 'md:inline'}`}>
            {badge}
          </span>
          <span className="sr-only">, {badge} à évaluer</span>
        </>
      )}
    </NavLink>
  )
}
