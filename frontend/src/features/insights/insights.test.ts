import { describe, expect, it } from 'vitest'
import { busiestSlot, delta, HEAT_STEPS, heatStep, presetRange, shortTime } from './api'

describe('indicadores', () => {
  it('monta os períodos rápidos', () => {
    const today = new Date(2026, 11, 6)
    expect(presetRange('7d', today)).toEqual(['2026-11-30', '2026-12-06'])
    expect(presetRange('30d', today)).toEqual(['2026-11-07', '2026-12-06'])
    expect(presetRange('month', today)).toEqual(['2026-12-01', '2026-12-06'])
    expect(presetRange('last-month', today)).toEqual(['2026-11-01', '2026-11-30'])
    expect(presetRange('last-month', new Date(2026, 0, 15))).toEqual(['2025-12-01', '2025-12-31'])
  })

  it('compara com o período anterior', () => {
    expect(delta(150, 100)).toBe(50)
    expect(delta(0, 100)).toBe(-100)
    expect(delta(10, 0)).toBeNull()
  })

  it('escreve os tempos da matriz', () => {
    expect([0, 45, 60, 65, 80, 600].map(shortTime)).toEqual(['0m', '45m', '1h', '1h05m', '1h20m', '10h'])
    expect(shortTime(null)).toBe('—')
  })

  it('pinta o mapa de calor do claro ao escuro', () => {
    expect(heatStep(0, 10)).toBe(0)
    expect(heatStep(1, 10)).toBe(1)
    expect(heatStep(10, 10)).toBe(HEAT_STEPS.length - 1)
  })
})

describe('busiestSlot', () => {
  it('mostra o dia e a hora com mais carros', () => {
    const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
    expect(busiestSlot(grid)).toBeNull()
    grid[0]![6] = 3
    grid[5]![9] = 2
    expect(busiestSlot(grid)).toBe('Segunda · 6h')
  })
})
