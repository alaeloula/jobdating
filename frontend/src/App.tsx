import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, RouterProvider } from 'react-router'
import AppRoutes from './AppRoutes'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false },
  },
})

/**
 * Routeur de DONNÉES (plan T-31 v1.2, décision 14) : nécessaire à `useBlocker` (confirmation avant de
 * quitter l'écran d'entretien avec des choix non sauvegardés). Une seule route « tout chemin » affiche
 * `AppRoutes` inchangé : routes, gardes et pages restent déclarées comme avant.
 */
const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
