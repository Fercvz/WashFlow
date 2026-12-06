import { describe, expect, it } from 'vitest'
import { addDays, isoDay } from './api'

describe('datas da agenda', () => {
  it('usa a data local, sem pular dia pelo fuso', () => {
    expect(isoDay(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31')
  })
  it('soma dias atravessando o mês e o ano', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})
