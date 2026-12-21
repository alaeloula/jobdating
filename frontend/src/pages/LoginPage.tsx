import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation } from 'react-router'
import { z } from 'zod'
import { useLogin } from '../auth/queries'
import { SESSION_EXPIRED_MESSAGE, type LoginLocationState } from '../auth/types'
import LoginShowcase from '../auth/LoginShowcase'
import { ApiError } from '../lib/api'

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Saisissez votre e-mail ou votre nom d'utilisateur."),
  password: z.string().min(1, 'Saisissez votre mot de passe.'),
})

type LoginForm = z.infer<typeof loginSchema>

/**
 * Écran de connexion (AUTH-01, maquette 00-connexion) : panneau animé « monde IT » et formulaire en
 * style terminal (T-46, choix du 01/12). Logique et messages de connexion inchangés.
 */
export default function LoginPage() {
  const location = useLocation()
  const state = location.state as LoginLocationState | null
  const login = useLogin()
  const [showPassword, setShowPassword] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) })

  const onSubmit = handleSubmit((values) => {
    // En cas de succès, la garde GuestOnly dirige vers la page demandée ou l'accueil du rôle.
    login.mutate(values, {
      onError: (error) => {
        if (error instanceof ApiError) {
          for (const field of ['identifier', 'password'] as const) {
            const message = error.errors[field]?.[0]
            if (message) setError(field, { message })
          }
        }
      },
    })
  })

  // Les erreurs par champ s'affichent sous les champs ; les autres (identifiants incorrects,
  // compte désactivé, trop de tentatives, réseau) dans le bandeau.
  const serverError =
    login.error instanceof ApiError
      ? Object.keys(login.error.errors).length > 0
        ? null
        : login.error.message
      : login.error
        ? 'Une erreur est survenue. Réessayez dans quelques instants.'
        : null
  const showExpired = state?.expired === true && !login.isError
  const showNotice = state?.notice !== undefined && !login.isError
  const notActivated = login.error instanceof ApiError && login.error.code === 'account_not_activated'

  const help = PROFILES.find((p) => p.key === profile)?.help ?? DEFAULT_HELP
  // Contre-revue T-46, option A : avec un message (session expirée, avis, erreur), la page se resserre
  // (bandeau mobile réduit au titre, lignes d'introduction masquées) pour garder le bouton à l'écran.
  const hasMessage = showExpired || showNotice || serverError !== null
  const message = 'rounded-xl border px-4 py-2 text-sm'

  return (
    <div className="min-h-screen bg-indigo-50 text-slate-900 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Animation « monde IT » à la place de la photo du campus (T-46, 01/12/2026) : panneau sur grand écran. */}
      <LoginShowcase className="hidden lg:flex" />

      <div className={`relative isolate flex flex-col justify-center px-4 py-4 sm:px-8 sm:py-6 lg:px-12 xl:px-16 ${hasMessage ? 'lg:py-4' : 'lg:py-8'}`}>
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_1px_1px,rgba(83,74,183,0.12)_1px,transparent_0)] [background-size:22px_22px]" />
        {/* Bandeau réduit sur mobile et tablette. */}
        <LoginShowcase compact bare={hasMessage} className="mx-auto mb-4 w-full max-w-2xl lg:hidden" />
        {/* Le panneau animé (bandeau sur mobile) porte la marque : titre gardé pour les lecteurs d'écran. */}
        <h1 className="sr-only">JobDating</h1>
        <p className="sr-only">YouCode</p>

        {/* Formulaire « terminal » (choix du 01/12) : grand, pas une petite carte, surtout sur ordinateur. */}
        <section className="mx-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-[#0f0d2e] text-indigo-100 shadow-2xl shadow-indigo-900/30 ring-1 ring-indigo-900/40">
          <div aria-hidden="true" className="flex items-center gap-2 border-b border-white/10 bg-white/[0.03] px-5 py-2.5 lg:py-3">
            <span className="h-3 w-3 rounded-full bg-rose-400" />
            <span className="h-3 w-3 rounded-full bg-amber-300" />
            <span className="h-3 w-3 rounded-full bg-emerald-400" />
            <span className="ml-3 font-mono text-sm text-indigo-200">connexion.sh — JobDating</span>
            <span className="ml-auto hidden font-mono text-xs text-indigo-300/60 sm:inline">YouCode</span>
          </div>

          <div className={`px-5 font-mono sm:px-8 lg:px-10 ${hasMessage ? 'py-4 lg:py-5' : 'py-5 lg:py-7 xl:py-9'}`}>
            <p aria-hidden="true" className={`text-sm text-emerald-300 lg:text-base ${hasMessage ? 'hidden' : 'hidden sm:block'}`}>
              <span className="text-indigo-300/70">~/jobdating</span> $ jobdating login
            </p>
            <h2 className="mt-1 font-sans text-2xl font-bold text-white sm:mt-2 sm:text-3xl xl:text-4xl">Connexion</h2>
            {!hasMessage && (
              <p className="mt-1 text-sm text-indigo-300 sm:mt-2 lg:text-base">
                <span aria-hidden="true"># </span>Choisissez votre profil pour savoir quel identifiant utiliser.
              </p>
            )}

            <div role="group" aria-label="Votre profil" className={`flex flex-wrap gap-1.5 sm:gap-2 ${hasMessage ? 'mt-3' : 'mt-4'}`}>
              {PROFILES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={profile === p.key}
                  onClick={() => setProfile((current) => (current === p.key ? null : p.key))}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs transition sm:px-3.5 sm:text-sm ${
                    profile === p.key
                      ? 'bg-emerald-400 text-emerald-950 shadow-md shadow-emerald-900/40'
                      : 'bg-white/5 text-indigo-100 ring-1 ring-white/15 hover:bg-white/10'
                  }`}
                >
                  <span aria-hidden="true" className={profile === p.key ? 'text-emerald-900' : 'text-violet-300'}>
                    --
                  </span>
                  {p.label}
                </button>
              ))}
            </div>

            {hasMessage && <div className="mt-4" />}
            {showExpired && (
              <p role="status" className={`${message} mt-2 border-amber-300/40 bg-amber-400/10 text-amber-100`}>
                <span aria-hidden="true">! </span>
                {SESSION_EXPIRED_MESSAGE}
              </p>
            )}

            {showNotice && (
              <p role="status" className={`${message} mt-2 border-emerald-300/40 bg-emerald-400/10 text-emerald-100`}>
                <span aria-hidden="true">✓ </span>
                {state?.notice}
              </p>
            )}

            {serverError && (
              <p role="alert" className={`${message} mt-2 border-rose-400/40 bg-rose-500/10 text-rose-100`}>
                <span aria-hidden="true">✗ </span>
                {serverError}
                {notActivated && (
                  <>
                    {' '}
                    <Link to="/activation" className="font-semibold text-white underline">
                      Recevoir un nouveau lien d’activation
                    </Link>
                  </>
                )}
              </p>
            )}

            <form onSubmit={onSubmit} noValidate className={hasMessage ? 'mt-4 space-y-3' : 'mt-5 space-y-4 lg:space-y-5'}>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-indigo-100 lg:text-base">
                  <span aria-hidden="true" className="text-violet-300">›</span>
                  <label htmlFor="identifier">E-mail ou nom d'utilisateur</label>
                </div>
                <div className="relative mt-2">
                  <UserGlyph className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-indigo-300" />
                  <input
                    id="identifier"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Votre identifiant"
                    aria-invalid={errors.identifier ? true : undefined}
                    aria-describedby="identifier-help"
                    className={`${field} pr-4`}
                    {...register('identifier')}
                  />
                </div>
                <p id="identifier-help" className="mt-2 text-sm text-indigo-300/90">
                  <span aria-hidden="true"># </span>
                  {help}
                </p>
                {errors.identifier && (
                  <p className="mt-1 text-sm text-rose-300">
                    <span aria-hidden="true">✗ </span>
                    {errors.identifier.message}
                  </p>
                )}
              </div>

              {/* Grille (contre-revue T-46, point 2) : libellé et lien « oublié » ont chacun leur colonne sur la
                  1re rangée et passent à la ligne si la place manque (texte agrandi) ; le lien reste APRÈS le
                  champ dans le code, donc dans l'ordre du clavier. */}
              <div className="grid grid-cols-[minmax(0,1fr)_fit-content(55%)] items-start gap-x-3">
                <div className="col-start-1 row-start-1 flex min-w-0 items-start gap-2 text-sm font-semibold text-indigo-100 lg:text-base">
                  <span aria-hidden="true" className="text-violet-300">›</span>
                  <label htmlFor="password" className="min-w-0 break-words">
                    Mot de passe
                  </label>
                </div>
                <div className="relative col-span-2 row-start-2 mt-2">
                  <LockGlyph className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-indigo-300" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    aria-invalid={errors.password ? true : undefined}
                    className={`${field} pr-14`}
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    className="absolute top-1/2 right-2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-indigo-200 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:outline-none"
                  >
                    <EyeGlyph open={showPassword} className="h-5 w-5" />
                  </button>
                </div>
                {errors.password && (
                  <p className="col-span-2 row-start-3 mt-1 text-sm text-rose-300">
                    <span aria-hidden="true">✗ </span>
                    {errors.password.message}
                  </p>
                )}
                <Link
                  to="/mot-de-passe-oublie"
                  className="col-start-2 row-start-1 text-right text-sm font-semibold break-words text-emerald-300 hover:text-emerald-200 hover:underline"
                >
                  Mot de passe oublié ?
                </Link>
              </div>

              <button
                type="submit"
                disabled={login.isPending}
                className="group flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-xl bg-emerald-400 px-4 text-lg font-bold lg:h-14 text-emerald-950 shadow-lg shadow-emerald-900/40 transition hover:bg-emerald-300 focus-visible:ring-4 focus-visible:ring-emerald-400/40 focus-visible:outline-none active:scale-[0.99] disabled:cursor-wait disabled:opacity-80"
              >
                {login.isPending ? (
                  <>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 motion-safe:animate-spin" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    Connexion…
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="font-mono text-emerald-800">./</span>
                    Se connecter
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 transition-transform motion-safe:group-hover:translate-x-1.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </>
                )}
              </button>
            </form>

            <p className="mt-8 border-t border-white/10 pt-5 text-sm text-indigo-300/80">
              <span aria-hidden="true"># </span>
              Entreprise : en cas d'oubli, adressez-vous à l'équipe d'organisation, qui réinitialisera votre mot de passe.
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}

const field =
  'block h-12 w-full rounded-xl border border-indigo-400/25 bg-[#1b1840] pl-12 font-mono text-base text-white caret-emerald-300 lg:h-14 lg:text-lg placeholder:text-indigo-300/80 transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30 focus:outline-none aria-[invalid=true]:border-rose-400/70'

type Profile = 'entreprise' | 'apprenant' | 'equipe'

const DEFAULT_HELP = "Entreprises : nom d'utilisateur de votre fiche de connexion. Apprenants : e-mail professionnel."

/** Aide à l'identifiant selon le profil (pastilles) ; rien n'est envoyé au serveur. */
const PROFILES: { key: Profile; label: string; help: string }[] = [
  { key: 'entreprise', label: 'Entreprise', help: "Entreprise : nom d'utilisateur imprimé sur votre fiche de connexion." },
  { key: 'apprenant', label: 'Apprenant', help: 'Apprenant : votre e-mail professionnel YouCode.' },
  { key: 'equipe', label: 'Équipe', help: 'Équipe CME, Direction, administration : votre e-mail professionnel.' },
]

function UserGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  )
}

function LockGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

function EyeGlyph({ open, className }: { open: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" />}
    </svg>
  )
}
