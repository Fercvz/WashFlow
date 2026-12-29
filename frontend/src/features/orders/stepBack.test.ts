import { describe, expect, it } from 'vitest'
import { stepBack } from './stepBack'

const now = Date.parse('2026-12-29T13:00:00Z')
const order = (status: Parameters<typeof stepBack>[0]['status'], delivered_at: string | null = null, deleted_at: string | null = null) => ({ status, delivered_at, deleted_at })

describe('voltar a etapa da OS', () => {
  it('volta uma etapa por vez, no tablet e no painel', () => {
    for (const staff of [false, true]) {
      expect(stepBack(order('in_progress'), staff, now)?.action).toBe('undoStart')
      expect(stepBack(order('ready'), staff, now)?.action).toBe('undoReady')
    }
  })

  it('não tem para onde voltar na fila, cancelada ou excluída', () => {
    expect(stepBack(order('queued'), false, now)).toBeNull()
    expect(stepBack(order('cancelled'), false, now)).toBeNull()
    expect(stepBack(order('ready', null, '2026-12-29T12:00:00Z'), false, now)).toBeNull()
  })

  it('finalizada: o tablet volta só nos 2 primeiros minutos', () => {
    expect(stepBack(order('delivered', '2026-12-29T12:58:30Z'), false, now)?.action).toBe('undoPay')
    expect(stepBack(order('delivered', '2026-12-29T12:58:00Z'), false, now)).toBeNull()
    expect(stepBack(order('delivered', '2026-12-29T12:59:30Z'), true, now)).toBeNull()
  })
})
