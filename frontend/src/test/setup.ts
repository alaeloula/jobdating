import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// Attente maximale des `findBy…` / `waitFor` : 3 s au lieu d'1 s. Sur un poste chargé (fichiers de
// tests en parallèle), certaines relectures dépassaient la seconde et des tests réussis seuls
// échouaient dans la suite complète (« envoi réussi », T-20). Un test qui doit échouer échoue toujours.
configure({ asyncUtilTimeout: 3000 })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
