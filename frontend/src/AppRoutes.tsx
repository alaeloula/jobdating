import { Navigate, Route, Routes } from 'react-router'
import { ApiEventsListener, GuestOnly, RequireAuth, RootRedirect } from './auth/guards'
import AppLayout from './layout/AppLayout'
import AccountsPage from './pages/AccountsPage'
import ActivationPage from './pages/ActivationPage'
import AlertsPage from './pages/AlertsPage'
import AuditLogPage from './pages/AuditLogPage'
import CompaniesPage from './pages/CompaniesPage'
import CompanyImportPage from './pages/CompanyImportPage'
import CompanyHomePage from './pages/CompanyHomePage'
import CompanyLearnerPage from './pages/CompanyLearnerPage'
import CompanyInterviewPage from './pages/CompanyInterviewPage'
import AgreementsPage from './pages/AgreementsPage'
import CompanyPassagesPage from './pages/CompanyPassagesPage'
import CompanyLearnersPage from './pages/CompanyLearnersPage'
import EventsPage from './pages/EventsPage'
import FollowUpsPage from './pages/FollowUpsPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import DashboardPage from './pages/DashboardPage'
import LearnerCompaniesPage from './pages/LearnerCompaniesPage'
import LearnerPassagesPage from './pages/LearnerPassagesPage'
import LearnerDayPage from './pages/LearnerDayPage'
import MyCvPage from './pages/MyCvPage'
import NotificationsPage from './pages/NotificationsPage'
import LearnerImportPage from './pages/LearnerImportPage'
import CvPage from './pages/CvPage'
import LearnersPage from './pages/LearnersPage'
import LocationsPage from './pages/LocationsPage'
import LoginPage from './pages/LoginPage'
import PassageCorrectionPage from './pages/PassageCorrectionPage'
import PassageCreatePage from './pages/PassageCreatePage'
import ProfilePage from './pages/ProfilePage'
import ProgramPage from './pages/ProgramPage'
import ReferentialsPage from './pages/ReferentialsPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import StatsPage from './pages/StatsPage'

/**
 * Routes de l'application. Chaque rôle a sa page d'accueil (AUTH-01) ;
 * la garde par rôle ne fait que guider l'interface, le serveur vérifie les droits.
 */
export default function AppRoutes() {
  return (
    <>
      <ApiEventsListener />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />

        {/* Liens reçus par e-mail (T-05) : accessibles avec ou sans session (décision B). */}
        <Route path="/activation" element={<ActivationPage />} />
        <Route path="/reinitialiser" element={<ResetPasswordPage />} />
        <Route
          path="/mot-de-passe-oublie"
          element={
            <GuestOnly>
              <ForgotPasswordPage />
            </GuestOnly>
          }
        />

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/profil" element={<ProfilePage />} />
            {/* Notifications (T-41) : les cinq rôles reçoivent ; le serveur juge des droits d'envoi. */}
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route element={<RequireAuth roles={['administrateur', 'cme', 'direction']} />}>
              {/* Tableau de bord (T-62) : vue globale de l'événement courant, relue toutes les 60 s. */}
              <Route path="/pilotage" element={<DashboardPage />} />
              {/* Alertes (T-42) : Direction en lecture seule. */}
              <Route path="/alertes" element={<AlertsPage />} />
              <Route path="/apprenants" element={<LearnersPage />} />
            </Route>
            <Route element={<RequireAuth roles={['administrateur']} />}>
              <Route path="/journal-audit" element={<AuditLogPage />} />
              <Route path="/apprenants/import" element={<LearnerImportPage />} />
              <Route path="/comptes" element={<AccountsPage />} />
              <Route path="/evenements" element={<EventsPage />} />
              {/* Régularisation d'un passage (ADM-10, T-43). */}
              <Route path="/suivi-passages/nouveau" element={<PassageCreatePage />} />
              <Route path="/suivi-passages/:id/corriger" element={<PassageCorrectionPage />} />
              <Route path="/entreprises/import" element={<CompanyImportPage />} />
            </Route>
            <Route element={<RequireAuth roles={['administrateur', 'cme']} />}>
              <Route path="/referentiels" element={<ReferentialsPage />} />
              <Route path="/emplacements" element={<LocationsPage />} />
              <Route path="/cv" element={<CvPage />} />
            </Route>
            {/* Statistiques (T-60) et Entreprises (T-11) : administrateur et CME ; Direction en lecture (T-62). */}
            <Route element={<RequireAuth roles={['administrateur', 'cme', 'direction']} />}>
              <Route path="/statistiques" element={<StatsPage />} />
              <Route path="/entreprises" element={<CompaniesPage />} />
            </Route>
            {/* Suivi des passages (T-44) : administrateur et CME (gestion), Direction (lecture). */}
            <Route element={<RequireAuth roles={['administrateur', 'cme', 'direction']} />}>
              <Route path="/suivi-passages" element={<FollowUpsPage />} />
              {/* Conventions de partenariat (T-66) : les trois rôles ajoutent, corrigent et suppriment (DECISIONS 21/12). */}
              <Route path="/conventions" element={<AgreementsPage />} />
            </Route>
            {/* Programme du courant (T-15) : CME (gestion) et Direction (lecture). */}
            <Route element={<RequireAuth roles={['cme', 'direction']} />}>
              <Route path="/programme" element={<ProgramPage />} />
            </Route>
            <Route element={<RequireAuth roles={['entreprise']} />}>
              <Route path="/entreprise" element={<CompanyHomePage />} />
              <Route path="/entreprise/apprenants" element={<CompanyLearnersPage />} />
              <Route path="/entreprise/apprenants/:id" element={<CompanyLearnerPage />} />
              <Route path="/entreprise/entretien/:id" element={<CompanyInterviewPage />} />
              <Route path="/entreprise/passages" element={<CompanyPassagesPage />} />
            </Route>
            <Route element={<RequireAuth roles={['apprenant']} />}>
              <Route path="/ma-journee" element={<LearnerDayPage />} />
              <Route path="/ma-journee/entreprises" element={<LearnerCompaniesPage />} />
              <Route path="/ma-journee/passages" element={<LearnerPassagesPage />} />
              <Route path="/mon-cv" element={<MyCvPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
