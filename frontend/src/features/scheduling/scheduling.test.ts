import { describe, expect, it } from 'vitest'
import { addDays, addMonths, groupByDay, groupHours, isActive, isoDay, monthGrid, monthLabel, monthStart } from './api'

describe('datas da agenda', () => {
  it('usa a data local, sem pular dia pelo fuso', () => {
    expect(isoDay(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31')
  })
  it('soma dias atravessando o mês e o ano', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('horário de funcionamento na página de agendamento', () => {
  it('junta dias seguidos com o mesmo horário', () => {
    const week = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, opens: '08:00:00', closes: '18:00:00' }))
    expect(groupHours([...week, { weekday: 5, opens: '08:00:00', closes: '13:00:00' }])).toEqual([
      'Seg a Sex · 08:00 às 18:00',
      'Sáb · 08:00 às 13:00',
    ])
  })
  it('não junta dias com um buraco no meio', () => {
    const h = (weekday: number) => ({ weekday, opens: '09:00', closes: '17:00' })
    expect(groupHours([h(4), h(0), h(2)])).toEqual(['Seg · 09:00 às 17:00', 'Qua · 09:00 às 17:00', 'Sex · 09:00 às 17:00'])
  })
})

describe('calendário do mês', () => {
  it('começa no domingo, com casas vazias antes do dia 1', () => {
    const grid = monthGrid('2026-12-01') // 1º de dezembro de 2026 é terça
    expect(grid.slice(0, 2)).toEqual([null, null])
    expect(grid[2]).toBe('2026-12-01')
    expect(grid.at(-1)).toBe('2026-12-31')
    expect(grid.filter(Boolean)).toHaveLength(31)
  })
  it('anda de mês em mês atravessando o ano', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
    expect(addMonths('2027-01-01', -1)).toBe('2026-12-01')
    expect(monthStart('2026-12-17')).toBe('2026-12-01')
    expect(monthLabel('2026-12-01')).toBe('Dezembro de 2026')
  })
  it('agrupa por dia na ordem do horário', () => {
    const groups = groupByDay([
      { starts_at: new Date(2026, 11, 12, 15).toISOString() },
      { starts_at: new Date(2026, 11, 11, 9).toISOString() },
      { starts_at: new Date(2026, 11, 12, 8).toISOString() },
    ])
    expect(groups.map(([d, l]) => [d, l.length])).toEqual([
      ['2026-12-11', 1],
      ['2026-12-12', 2],
    ])
    expect(new Date(groups[1]![1][0]!.starts_at).getHours()).toBe(8)
  })
  it('não conta recusados, vencidos e cancelados', () => {
    expect(isActive({ status: 'confirmed' })).toBe(true)
    expect(isActive({ status: 'cancelled' })).toBe(false)
    expect(isActive({ status: 'expired' })).toBe(false)
  })
})
