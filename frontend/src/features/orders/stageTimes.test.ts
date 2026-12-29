import { describe, expect, it } from 'vitest'
import { durationLabel, stageTimes } from './stageTimes'

const at = (time: string) => `2026-12-29T${time}Z`
const now = Date.parse(at('15:00:00'))
const order = (o: Partial<Parameters<typeof stageTimes>[0]>) => ({
  status: 'queued' as const, created_at: at('13:00:00'), started_at: null, ready_at: null, delivered_at: null, cancelled_at: null, ...o,
})
const minutes = (o: Partial<Parameters<typeof stageTimes>[0]>) => stageTimes(order(o), now).map((s) => s.minutes)
const running = (o: Partial<Parameters<typeof stageTimes>[0]>) => stageTimes(order(o), now).map((s) => s.running)

describe('tempo em cada etapa', () => {
  it('vai se preenchendo conforme o carro avança', () => {
    expect(minutes({})).toEqual([120, null, null])
    expect(running({})).toEqual([true, false, false])

    const started = { status: 'in_progress' as const, started_at: at('13:20:00') }
    expect(minutes(started)).toEqual([20, 100, null])
    expect(running(started)).toEqual([false, true, false])

    const ready = { ...started, status: 'ready' as const, ready_at: at('14:05:00') }
    expect(minutes(ready)).toEqual([20, 45, 55])
    expect(running(ready)).toEqual([false, false, true])

    const delivered = { ...ready, status: 'delivered' as const, delivered_at: at('14:15:00') }
    expect(minutes(delivered)).toEqual([20, 45, 10])
    expect(running(delivered)).toEqual([false, false, false])
  })

  it('voltou de pronta para lavando: a lavagem conta desde o início dela', () => {
    expect(minutes({ status: 'in_progress', started_at: at('13:20:00'), ready_at: null })).toEqual([20, 100, null])
  })

  it('da fila direto para pronto: não inventa tempo de lavagem', () => {
    const [queue, wash, wait] = stageTimes(order({ status: 'ready', started_at: at('14:00:00'), ready_at: at('14:00:00') }), now)
    expect([queue?.minutes, wash?.skipped, wait?.minutes]).toEqual([60, true, 60])
  })

  it('cancelada: para de contar na hora do cancelamento', () => {
    const o = { status: 'cancelled' as const, started_at: at('13:20:00'), cancelled_at: at('13:30:00') }
    expect(minutes(o)).toEqual([20, 10, null])
    expect(running(o)).toEqual([false, false, false])
  })

  it('bate com os horários mostrados e não fica negativo com o relógio do aparelho atrasado', () => {
    expect(minutes({ status: 'in_progress', created_at: at('13:00:50'), started_at: at('13:18:10') })[0]).toBe(18)
    expect(minutes({ created_at: at('15:03:00') })[0]).toBe(0)
  })
})

it('escreve a duração', () => {
  expect([0, 45, 60, 125, 1440, 3000].map(durationLabel)).toEqual(['menos de 1 min', '45 min', '1h', '2h05', '1 dia', '2 dias e 2h'])
})
