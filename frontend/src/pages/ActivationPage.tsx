import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { useMe } from '../auth/queries'
import { clearClientSession, logoutOtherAccount, sessionTransition } from '../auth/session'
import type { CurrentUser } from '../auth/types'
import { ApiError, apiRequest, nextSessionEpoch } from '../lib/api'
import {
  Alert,
  EmailLinkForm,
  NewPasswordFields,
  OtherAccountBanner,
  PublicShell,
} from '../passwords/components'
import { buttonClass, errorMessage, newPasswordSchema, type NewPasswordForm } from '../passwords/form'
import { useLinkToken, type LinkToken } from '../passwords/useLinkToken'

/**
 * Activer mon compte (AUTH-02) : comptes CME, Direction et administrateur. Le lien (48 h, usage
 * unique) permet de choisir son mot de passe puis ouvre la session (connexion automatique).
 */
export default function ActivationPage() {
  const link = useLinkToken('/activation/check')
  // Nouveau lien ouvert sur la page déjà affichée : formulaire vide, sans message de l'ancien (T-49, E-03).
  return <ActivationForm key={link.id} link={link} />
}

function ActivationForm({ link }: { link: LinkToken }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: currentUser } = useMe()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<NewPasswordForm>({ resolver: zodResolver(newPasswordSchema) })

  const onSubmit = handleSubmit(async (values) => {
    const token = link.token
    if (!token) return
    setSubmitError(null)
    setPending(true)
    try {
      // Changement de session à la file, jusqu'à l'identité installée (contre-revue 2 du code T-62, constat 1).
      const user = await sessionTransition(async () => {
        // Décision B : un autre compte connecté ici est d'abord déconnecté (le serveur le fait aussi).
        if (currentUser) await logoutOtherAccount(queryClient)
        // L'activation ouvre une session : nouveau numéro AVANT l'envoi (contre-revue 1 du code T-62, constat 1).
        nextSessionEpoch()
        const response = await apiRequest<{ data: CurrentUser }>('/activation', {
          method: 'POST',
          body: { token, ...values },
          silent: true,
        })
        // Nouvelle identité : aucune donnée du compte précédent ne reste en mémoire.
        clearClientSession(queryClient, response.data, false)
        return response.data
      })
      // Succès tardif d'un ancien lien : la session est à jour, le nouveau formulaire et son lien restent (revue T-49, constat 2).
      if (!link.isCurrent(link.id)) return
      link.clear()
      reset()
      navigate(user.home, { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 410) {
        link.invalidate(token)
      } else if (error instanceof ApiError && Object.keys(error.errors).length > 0) {
        // Erreur récupérable : le lien reste en mémoire pour corriger et réessayer.
        for (const field of ['password', 'password_confirmation'] as const) {
          const message = error.errors[field]?.[0]
          if (message) setError(field, { message })
        }
      } else {
        setSubmitError(errorMessage(error))
      }
    } finally {
      setPending(false)
    }
  })

  return (
    <PublicShell title="Activer mon compte">
      {link.status === 'checking' && <p className="mt-4 text-slate-600" role="status">Vérification du lien…</p>}

      {link.status === 'error' && <Alert>Le lien n’a pas pu être vérifié. Vérifiez votre connexion et rouvrez le lien reçu par e-mail.</Alert>}

      {(link.status === 'invalid' || link.status === 'missing') && (
        <>
          <Alert tone="info">
            {link.status === 'invalid'
              ? 'Ce lien n’est plus valable. Il a expiré ou a déjà été utilisé.'
              : 'Ouvrez à nouveau le lien reçu par e-mail.'}
          </Alert>
          <p className="mt-4 text-slate-700">Recevoir un nouveau lien d’activation :</p>
          <EmailLinkForm path="/activation/resend" submitLabel="Recevoir un nouveau lien" />
        </>
      )}

      {link.status === 'valid' && (
        <>
          <p className="mt-3 text-slate-700">
            {link.firstName ? `Bonjour ${link.firstName}, choisissez` : 'Choisissez'} votre mot de passe pour activer votre compte.
          </p>
          {currentUser && <OtherAccountBanner user={currentUser} />}
          {submitError && <Alert>{submitError}</Alert>}
          <form onSubmit={onSubmit} noValidate className="mt-5 space-y-5">
            <NewPasswordFields register={register} errors={errors} />
            <button type="submit" disabled={pending} className={buttonClass}>
              {pending ? 'Activation…' : 'Activer mon compte'}
            </button>
          </form>
        </>
      )}

      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="font-semibold text-indigo-700 hover:underline">
          Retour à la connexion
        </Link>
      </p>
    </PublicShell>
  )
}
