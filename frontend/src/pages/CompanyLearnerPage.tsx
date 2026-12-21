import { useLocation, useNavigate, useParams } from 'react-router'
import CompanyLearnerSheet from '../companies/CompanyLearnerSheet'
import InterviewAction from '../companies/InterviewAction'
import { listUrlFrom } from '../companies/passagesApi'
import { ArrowLeftGlyph, EmptyState, UsersGlyph } from '../companies/ui'

/**
 * Page de la fiche sur mobile (maquette entreprise-03 ; plan T-24 v1.1, § 3.4) : barre de retour, blocs
 * empilés, action principale fixée en bas. « Retour » rend la liste avec sa recherche et ses filtres
 * (portés par l'adresse) ; arrivée directe : retour vers la liste.
 */
export default function CompanyLearnerPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const fromList = (location.state as { fromList?: boolean } | null)?.fromList === true
  const learnerId = Number(id)

  const back = () => {
    if (fromList) navigate(-1)
    else navigate('/entreprise/apprenants')
  }

  return (
    <section className="space-y-4 pb-28">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={back}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]"
        >
          <ArrowLeftGlyph className="h-4 w-4" />
          Retour
        </button>
        <p className="text-lg font-bold text-slate-900">Fiche apprenant</p>
      </div>
      {Number.isInteger(learnerId) && learnerId > 0 ? (
        <>
          <CompanyLearnerSheet id={learnerId} titleId="fiche-apprenant-titre" layout="page" />
          <div className="fixed inset-x-0 bottom-16 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
            <InterviewAction key={learnerId} learnerId={learnerId} describedBy="fiche-apprenant-entretien" listUrl={listUrlFrom(location.state)} />
          </div>
        </>
      ) : (
        <EmptyState icon={<UsersGlyph className="h-6 w-6" />} title="Fiche indisponible">
          <p role="alert" className="text-sm text-slate-600">
            Cet apprenant n’est plus disponible.
          </p>
        </EmptyState>
      )}
    </section>
  )
}
