import { describe, expect, it } from 'vitest'
import { navFor } from '@/features/panel/nav'
import type { Wage } from './api'
import { byDay, daysText, shiftDay, wageBody, wageForm, wageMissing, wageTotal } from './wages'

const wage = (over: Partial<Wage> = {}): Wage => ({
  id: '1',
  employee_id: 'e',
  employee_name: 'João',
  work_date: '2026-12-29',
  presence: 'full',
  amount_cents: 12000,
  extra_cents: 0,
  extra_note: null,
  total_cents: 12000,
  paid: true,
  ...over,
})

describe('diárias', () => {
  it('meio dia não muda o valor digitado', () => {
    const f = { ...wageForm(null), presence: 'half' as const, amount: '120', paid: 'yes' as const }
    expect(wageBody(f)).toEqual({ presence: 'half', amount_cents: 12000, extra_cents: 0, extra_note: null, paid: true })
  })

  it('extra soma ou desconta, e volta igual ao abrir de novo', () => {
    const saved = wage({ extra_cents: -3000, extra_note: 'Vale', total_cents: 9000, paid: false })
    const f = wageForm(saved)
    expect(f.extraKind).toBe('subtract')
    expect(wageTotal(f)).toBe(9000)
    expect(wageBody(f)).toEqual({ presence: 'full', amount_cents: 12000, extra_cents: -3000, extra_note: 'Vale', paid: false })
  })

  it('pede presença e, com valor, se já pagou', () => {
    const f = wageForm(null)
    expect(wageMissing(f)).toBe('Escolha se veio trabalhar.')
    expect(wageMissing({ ...f, presence: 'absent' })).toBeNull()
    expect(wageMissing({ ...f, presence: 'full', amount: '100' })).toBe('Escolha se já pagou.')
    expect(wageMissing({ ...f, presence: 'full', amount: '10', extra: '20', extraKind: 'subtract' })).toContain('desconto')
  })

  it('agrupa por dia, soma e escreve os dias', () => {
    const groups = byDay([wage(), wage({ id: '2', total_cents: 6000 }), wage({ id: '3', work_date: '2026-12-28' })])
    expect(groups.map((g) => [g.day, g.total, g.wages.length])).toEqual([
      ['2026-12-29', 18000, 2],
      ['2026-12-28', 12000, 1],
    ])
    expect(daysText({ full_days: 3, half_days: 1, absences: 0 })).toBe('3 dias inteiros · 1 meio dia')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('só o dono vê Equipe e Indicadores no menu', () => {
    const labels = (owner: boolean) => navFor(owner).map((n) => n.label)
    expect(labels(true)).toEqual(expect.arrayContaining(['Equipe', 'Indicadores']))
    expect(labels(false)).not.toContain('Equipe')
    expect(labels(false)).not.toContain('Indicadores')
  })
})
