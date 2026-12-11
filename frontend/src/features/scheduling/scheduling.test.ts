import { describe, expect, it } from 'vitest'
import { addDays, groupHours, isoDay } from './api'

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
