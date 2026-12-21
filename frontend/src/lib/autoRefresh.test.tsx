import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { AUTO_REFRESH_MS, outcomeOf, useAutoRefresh, type RefreshOutcome } from './autoRefresh'
import { useEditingFlag } from './editing'

/**
 * Actualisation automatique (plan T-62 v1.3, § 3.2) : échéance de 60 s, onglet caché, retour sur l'onglet,
 * report pendant une saisie, lecture en vol, arrêt sur 401 / 403, cycle interrompu, démontage.
 */
function Probe({ refresh, enabled = true }: { refresh: () => Promise<RefreshOutcome>; enabled?: boolean }) {
  useAutoRefresh({ refresh, enabled })
  return null
}
function Flag({ on }: { on: boolean }) {
  useEditingFlag(on)
  return null
}

let visibility: DocumentVisibilityState = 'visible'
function setVisibility(value: DocumentVisibilityState) {
  visibility = value
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}
const advance = (ms: number) => act(async () => {
  await vi.advanceTimersByTimeAsync(ms)
})

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useAutoRefresh', () => {
  it('relit à chaque échéance de 60 s, jamais avant', async () => {
    const refresh = vi.fn(async () => 'ok' as const)
    render(<Probe refresh={refresh} />)
    await advance(AUTO_REFRESH_MS - 1)
    expect(refresh).toHaveBeenCalledTimes(0)
    await advance(1)
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(AUTO_REFRESH_MS)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('onglet caché : rien ; retour après plus de 60 s : tout de suite ; retour avant : temps restant', async () => {
    const refresh = vi.fn(async () => 'ok' as const)
    render(<Probe refresh={refresh} />)
    setVisibility('hidden')
    await advance(70_000)
    expect(refresh).toHaveBeenCalledTimes(0)
    setVisibility('visible')
    await advance(0)
    expect(refresh).toHaveBeenCalledTimes(1)

    await advance(10_000)
    setVisibility('hidden')
    await advance(10_000)
    setVisibility('visible')
    await advance(0)
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(39_999)
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('saisie déclarée (drapeau, sans focus) : relecture reportée, faite à la fin de la saisie', async () => {
    const refresh = vi.fn(async () => 'ok' as const)
    const view = render(
      <>
        <Probe refresh={refresh} />
        <Flag on />
      </>,
    )
    await advance(AUTO_REFRESH_MS * 2)
    expect(refresh).toHaveBeenCalledTimes(0)
    view.rerender(
      <>
        <Probe refresh={refresh} />
        <Flag on={false} />
      </>,
    )
    await advance(0)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('focus dans un champ de saisie : reportée ; une case à cocher ne compte pas', async () => {
    const refresh = vi.fn(async () => 'ok' as const)
    render(<Probe refresh={refresh} />)
    const field = document.createElement('textarea')
    const box = document.createElement('input')
    box.type = 'checkbox'
    document.body.append(field, box)
    act(() => field.focus())
    await advance(AUTO_REFRESH_MS)
    expect(refresh).toHaveBeenCalledTimes(0)
    act(() => box.focus())
    await advance(0)
    expect(refresh).toHaveBeenCalledTimes(1)
    field.remove()
    box.remove()
  })

  it('relecture encore en vol : aucune autre ne part', async () => {
    const refresh = vi.fn(() => new Promise<RefreshOutcome>(() => undefined))
    render(<Probe refresh={refresh} />)
    await advance(AUTO_REFRESH_MS * 4)
    setVisibility('hidden')
    setVisibility('visible')
    await advance(0)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('`stop` (401 / 403) : plus aucune échéance', async () => {
    const refresh = vi.fn(async () => 'stop' as const)
    render(<Probe refresh={refresh} />)
    await advance(AUTO_REFRESH_MS * 3)
    setVisibility('hidden')
    setVisibility('visible')
    await advance(AUTO_REFRESH_MS)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('cycle interrompu (`pending`) : repris une seule fois au retour', async () => {
    const refresh = vi.fn(async () => (visibility === 'hidden' ? ('pending' as const) : ('ok' as const)))
    render(<Probe refresh={refresh} />)
    visibility = 'hidden'
    // L'échéance part (onglet encore annoncé visible au contrôle), le cycle s'interrompt sur l'onglet caché.
    const spy = vi.spyOn(document, 'visibilityState', 'get')
    spy.mockReturnValueOnce('visible').mockReturnValueOnce('visible')
    await advance(AUTO_REFRESH_MS)
    spy.mockRestore()
    expect(refresh).toHaveBeenCalledTimes(1)
    await advance(AUTO_REFRESH_MS * 2)
    expect(refresh).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await advance(0)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('écran démonté ou désactivé : aucune relecture', async () => {
    const refresh = vi.fn(async () => 'ok' as const)
    const view = render(<Probe refresh={refresh} />)
    view.unmount()
    render(<Probe refresh={refresh} enabled={false} />)
    await advance(AUTO_REFRESH_MS * 3)
    expect(refresh).toHaveBeenCalledTimes(0)
  })

  it('issue lue sur le RÉSULTAT des relectures : 401 et 403 arrêtent, une panne non', () => {
    expect(outcomeOf([{ error: null }, { error: new ApiError(401, 'Session') }])).toBe('stop')
    expect(outcomeOf([{ error: new ApiError(403, 'Refus') }])).toBe('stop')
    expect(outcomeOf([{ error: new ApiError(503, 'Panne') }, { error: null }])).toBe('ok')
  })
})
